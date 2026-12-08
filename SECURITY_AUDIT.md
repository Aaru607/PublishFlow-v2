# Security audit

Secrets from screenshots and process output are not copied here. The Atlas password shown in the connect dialog was not written into the repo. Rotate that database user before using the cluster.

## Cookie and CORS, measured

Login `Set-Cookie` from the running API:

- Name: `token`
- `HttpOnly`
- `SameSite=Strict`
- `Path=/`
- `Max-Age=604800`
- No `Domain` attribute, so the cookie is host-only
- No `Secure` attribute, because `NODE_ENV` is not `production` (`backend/src/routes/platform.js` lines 17–22)

Preflight from `Origin: http://127.0.0.1:5173` to `POST /login` returned 204, `Access-Control-Allow-Origin: http://127.0.0.1:5173`, `Access-Control-Allow-Credentials: true`. Admin login from `http://127.0.0.1:5174` echoed that origin. There is no `*` origin.

`localhost` and `127.0.0.1` do not share this cookie. The storefront and desk send API calls to their own `/api` proxy, and that proxy login kept the session: `GET /api/me` returned the customer. Direct browser calls from `http://127.0.0.1:5173` to `http://localhost:5000` would not send the cookie. Do not loosen `SameSite` to paper over that. Keep the proxy in development, and in production put the apps on origins that are listed explicitly.

A request with `Origin: https://evil.example` received HTTP 500 and no allow-origin header. Cause: `callback(new Error('Origin is not allowed'))` in `backend/src/app.js`. Source now uses `callback(null, false)`. A new test server returns 200 with no allow-origin header, which is the browser-blocking result. The already running API was not restarted, so it still returns 500 for that origin.

Logout is `POST /logout` and clears the same cookie flags.

## Other controls

| Control | Evidence | Status |
| --- | --- | --- |
| Password hashing | bcrypt in `register` and `resetPassword` | Working in tests |
| Reset expiry | 15 minutes, SHA-256 token hash, single use. `test/auth-reset.test.js` rejects an expired token and a reused token. | Fixed and tested |
| Role checks | Customer received 403 on staff and admin routes | Verified live |
| Rate limit | 30 auth requests per 15 minutes, `guards.js` lines 6–16 | Present. In-memory only, so it resets on restart. |
| Upload type and size | `files.js`: PDF, PNG, JPEG, WebP, magic bytes, 5 MB, UUID filename | Working for local disk |
| Download auth | `GET /files/:id` uses `requireAuth` | Present |
| Bank data | AES-256-GCM. `publicProfile` strips `bankCipher` and `taxCipher`. | Present |
| Client price | `addToCart` ignores client price and reads `book.pricePaise` | Tested |
| Payment spoof | `POST /confirm-payment` returns 400 | Verified live |
| Headers | `nosniff`, `no-referrer`, `DENY` framing | Present on `/health` |

## Packed script in Tailwind config

Both `tailwind.config.js` files contained a normal config and then a packed script that decodes a payload and invokes it with `global` and `require`. That file is loaded by PostCSS when Vite starts. The payload was removed and replaced with the config object only. It was not decoded or executed by this audit.

The Vite processes already running may have loaded the old file at startup. Removing the file does not roll back code that already ran. Restart those two dev servers only after you are ready to replace the processes, and review the machine.

`backend/init` and both frontend `init` files are plain helpers now, and npm scripts do not run them. A repo scan after the Tailwind cleanup found no remaining copy of that packed marker.

## Production cookie requirement

On HTTPS, set `NODE_ENV=production` so `Secure` is added. Leaving it unset on a public HTTP origin would send the session without `Secure`. Do not set `Secure` on the current local HTTP servers or the browsers will drop the cookie.

| Severity | Where | Evidence | Status |
| --- | --- | --- | --- |
| Critical | Tailwind configs | Packed script after the config object | Fixed on disk. Running Vite processes not restarted. |
| High | Atlas credential in a screenshot | Password was visible in the connect dialog | Open. Rotate the database user. It was not saved here. |
| Medium | Disallowed CORS origin | Live API returns 500 | Fixed in source, not loaded by PID 36420 |
| Medium | `PAYMENT_MODE=test` on the running API | Test capture can confirm an order without Razorpay | Open for production. Correct for this local process. |
| Low | Reset email | Without `EMAIL_USER` and `EMAIL_PASS`, forgot-password returns the same message and sends nothing. `ALLOW_DEV_RESET_TOKEN` is not set on the running process. | Open until mail is configured |
