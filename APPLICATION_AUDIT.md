# Application audit

Date: 2026-12-10. The three development processes were left running. Nothing was restarted, and no data store was deleted.

## Services

| Service | Address | Listener | Result |
| --- | --- | --- | --- |
| API | http://localhost:5000 and http://127.0.0.1:5000 | one `node` process, PID 36420, port 5000 | `GET /health` returned 200. Body driver is `memory`. |
| Storefront | http://127.0.0.1:5173 | one `node` process, PID 37438 | HTTP 200 HTML |
| Admin desk | http://127.0.0.1:5174 | one `node` process, PID 37440 | HTTP 200 HTML |

No second listener was found on 5000, 5173, or 5174. `backend/.env` is absent. The API process was started with `JWT_SECRET`, `BANK_ENCRYPTION_KEY`, `PAYMENT_MODE=test`, `DATA_DRIVER=memory`, and `SEED_DEMO=true` in its environment. It logged `injecting env (0) from .env`.

There is no TypeScript project. `node --check` passed for `src/app.js`, `src/index.js`, `src/routes/platform.js`, `src/services/platform.js`, `src/services/files.js`, and `src/middleware/guards.js`.

## Packages and scripts

- `backend/package.json`: `test` runs `node --test test/**/*.test.js`. `start` runs `nodemon src/index.js`. Dependencies include Express 5, bcrypt, cookie-parser, cors, jsonwebtoken, Supabase, `pg`, Redis, and Nodemailer. The mounted app does not use Supabase, `pg`, or MongoDB.
- `user-frontend/package.json` and `admin-frontend/package.json`: `dev`, `build`, `lint`, `preview` are Vite and ESLint. Both `dev` scripts are plain `vite`. They do not execute `init`.
- `backend/init`, `user-frontend/init`, and `admin-frontend/init` are readable directory helpers and are not called by npm scripts.

## Architecture

Three apps. The API in `backend/src/app.js` mounts `backend/src/routes/platform.js`. Old controllers and models remain on disk and are not mounted. Both React apps use Redux and React Router. Dev servers proxy `/api` to port 5000 (`VITE_API_URL=/api` in `.env.development`).

Authentication is a JWT in an httpOnly cookie named `token`. Roles are `super_admin`, `admin`, `finance`, `author`, and `customer`. Clerk is not present.

The live database is the transactional JSON store at `backend/data/dev-store.json`. `GET /health` reports `driver: memory`. MongoDB Atlas and Cloudflare R2 are not imported. Supabase is only referenced by unmounted legacy models and by `backend/src/store/index.js`, which loads `./supabase` only when `DATA_DRIVER=supabase`. That module does not exist.

## Customer and admin behavior verified on the running API

- `GET /books?q=Paper` returned 200 and one book, The Paper Season. `q=zzzz-no-such-book` returned 200 and no matches. `GET /categories` returned 200.
- Customer login and admin login returned 200 and a user object with `id`, `username`, `email`, `role`, `createdAt`. No `passwordHash`.
- A customer calling `POST /admin/login` received 403, “This portal is for publishing staff”.
- Customer cookie: `GET /me` 200, `GET /analytics/admin` 403, `GET /authors` 403, `GET /manuscripts` 403, `GET /settings` 403, `POST /confirm-payment` 400.
- Admin cookie: `GET /me` 200, `GET /analytics/admin` 200.
- Missing cookie: 401. Tampered token, expired token, and a token signed with the wrong secret: 401.
- Storefront proxy `POST /api/login` then `GET /api/me` returned the customer. Admin proxy `POST /api/admin/login` then `GET /api/analytics/admin` returned 200.
- Cart pricing is taken from the stored book price in `addToCart` (`backend/src/services/platform.js` around line 398). The integration test posts `price: 1` and still gets the catalog total.

Browser checkout, invoice, author studio, and admin dashboard were exercised in the previous session against these same processes. This pass rechecked them through the live HTTP API and the Vite proxy rather than by restarting.

## Findings

| Severity | Where | Evidence | Status |
| --- | --- | --- | --- |
| Critical | `user-frontend/tailwind.config.js` and `admin-frontend/tailwind.config.js` | A readable Tailwind config was followed by a packed script (`var bx`, decoder, `global`/`require`). PostCSS loads this file when Vite starts. | Fixed on disk. The running Vite processes were not restarted, so a start that already loaded the old file is not undone. |
| Medium | `backend/src/app.js` origin callback | A disallowed `Origin` called `callback(new Error(...))`. The live API returned HTTP 500 and no `Access-Control-Allow-Origin`. | Fixed in source and covered by `test/auth-reset.test.js`. The running API process has not been restarted, so it still returns 500 for that case. |
| Low | Legacy admin pages | `ForgotPassword.jsx` is not mounted by the current desk router. Its empty failure path does not tell the user the request failed. | Open. Current desk login does not use this page. |
| Info | `backend/.env` | File is absent. | Open. Production secrets are not configured. |

The CWY shared-mailbox screenshots are a different product. They are not part of this repository.
