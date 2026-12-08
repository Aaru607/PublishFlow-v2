# Development status

The current local stack answers on all three ports. The product workflows that the API tests cover are implemented against the memory store. The app is not production-hosted yet.

## Working now

- API health, public catalog search, categories, and book detail.
- Customer and author login on the storefront, staff login on the desk, logout cookie clearing, and session restore through the `/api` proxy.
- Customers are rejected from the staff login and from admin, manuscript, author-list, and settings routes.
- Cart totals use the stored price.
- Orders, test-mode capture, invoices, royalty ledger, refunds, and payout approval are covered by `backend/test/api.test.js`.
- Manuscript transition rules and the Razorpay signature check are covered by `backend/test/finance.test.js`.
- Password reset expiry and reuse are covered by `backend/test/auth-reset.test.js`.

## Not production ready

- Data is the JSON file store. MongoDB is not connected. Supabase is not the live driver.
- Razorpay hosted checkout has no keys on the running process.
- `PAYMENT_MODE=test` is on, so test capture can confirm orders.
- `NODE_ENV` is not `production`, so the session cookie is not `Secure`.
- Cloudflare R2 is not implemented. Uploads stay on local disk.
- Password reset email is not configured.
- The CORS denial fix and the Tailwind payload removal are on disk. The three running processes were not restarted, so they do not yet include the CORS source change, and the Vite processes may already have loaded the old Tailwind file.

## Commands executed

```text
node --test test/finance.test.js test/api.test.js test/auth-reset.test.js
```

8 passed, 0 failed.

```text
node --check src/app.js src/index.js src/routes/platform.js src/services/platform.js src/services/files.js src/middleware/guards.js
```

Passed.

```text
npx eslint .
```

Exit 0 in `user-frontend` and `admin-frontend` after the payload removal and unused-variable fixes. ESLint ignores `dist` and `node_modules`.

```text
npm run build
```

Both Vite production builds succeeded (storefront 63 modules, desk 61 modules).

No TypeScript check exists. There is no `tsc` script.

## Outstanding

1. Restart the API only when you want the CORS denial fix loaded. Restart the two Vite servers only when you want them to start from the cleaned Tailwind configs.
2. Rotate the exposed Atlas user and keep the new URI in an uncommitted `backend/.env`.
3. Choose the hosted database and implement a driver that matches the memory store methods before pointing production at it.
4. Set Razorpay test keys or keep manual finance capture, and turn off `PAYMENT_MODE=test` for a real launch.
5. Set `NODE_ENV=production` and explicit `USER_URL` / `ADMIN_URL` on the HTTPS deployment.
