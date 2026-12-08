# API audit

The live router is `backend/src/routes/platform.js`. Legacy route files under `backend/src/routes` are not mounted by `backend/src/index.js`.

Responses use JSON. Errors are `{ message }` from `backend/src/app.js`. Validation uses `requireFields` and explicit checks in `backend/src/services/platform.js`. Authorization is `requireAuth` plus `requireRoles` in `backend/src/middleware/guards.js`. `super_admin` passes every role check. Pagination is `paginate()` on list endpoints.

## Route groups

| Area | Methods | Auth |
| --- | --- | --- |
| Health | `GET /health` | Public. Returns `{ ok, service, driver }`. |
| Session | `POST /register`, `POST /login`, `POST /admin/login`, `POST /logout`, `GET /me`, `GET /auth` | Login routes are rate limited, 30 per 15 minutes per IP and path. Logout and `/me` require a cookie. |
| Password | `POST /admin/forgot-password`, `POST /admin/reset-password` | Staff accounts only. Reset tokens are SHA-256 hashed and expire after 15 minutes. |
| Staff | `POST /staff` | `super_admin` |
| Catalog | `GET /categories`, `GET /books`, `GET /books/:id` | Public. Unpublished books are hidden from customers. |
| Catalog writes | `POST /categories`, `POST /admin/books`, `POST /admin/add-book`, `PATCH /admin/books/:id`, `DELETE /admin/books/:id` | `admin` |
| Cart and orders | `/cart`, `/add-to-cart`, `/orders` | `customer` or `author` for writes. Staff can read orders. |
| Payments | `/payments/config`, `/payments/razorpay/order`, `/payments/verify`, `/payments/test-capture`, `/payments/manual`, `POST /confirm-payment` | See payment section. |
| Authors and files | `/authors`, `/authors/me`, `/files/:id` | Role checks. File download requires a session. |
| Manuscripts | `/manuscripts`, `POST /manuscripts/:id/transition` | Author or admin. Transitions are validated. |
| Royalties and payouts | `/royalty-agreements`, `/royalties/*`, `/payouts` | Author, admin, or finance as declared on each route. |
| Analytics | `/analytics/admin`, `/analytics/author`, `/analytics/finance` | Matching role. |
| Settings and audit | `GET /settings`, `PATCH /settings`, `GET /audit` | Settings patch is `super_admin` only. |

## Live authorization results

Captured against the running API. Tokens are not recorded here.

| Request | Result |
| --- | --- |
| `GET /analytics/admin` with no cookie | 401 Unauthorized |
| Customer cookie on `/analytics/admin`, `/authors`, `/manuscripts`, `/settings` | 403 Forbidden |
| Customer `POST /admin/login` | 403 This portal is for publishing staff |
| Admin cookie on `/analytics/admin` and `/me` | 200 |
| `token=aaa.bbb.ccc` | 401 |
| Expired JWT | 401 |
| JWT signed with a different secret | 401 |
| `POST /confirm-payment` with a customer cookie | 400 Frontend payment success is not accepted |

Login JSON keys were `message`, `id`, `username`, `email`, `role`, `createdAt`. A scan of those bodies found no `passwordHash`, reset token, bank cipher, or service key.

## Payments

`POST /confirm-payment` (`platform.js` line 177) always throws 400. It cannot mark an order paid.

Real Razorpay checkout is implemented in `createRazorpayOrder` and `verifyPayment`: the server creates the order, checks the HMAC, then compares the amount. The running process has no Razorpay key, so hosted checkout is unavailable.

`POST /payments/test-capture` (`platform.js` line 648) works only when `PAYMENT_MODE=test`. The running process is in that mode. Captures are stored as provider `razorpay_test` and `mode: "test"`. That is a labeled test path, not an unverified browser success. Production must set `PAYMENT_MODE` to something other than `test` before launch. Manual capture requires a finance or admin role and a payment reference.

## Data driver

Queries in the live path are synchronous methods on `backend/src/store/memory.js`. They are not MongoDB and not Supabase. `backend/sql/001_publishflow.sql` describes the Postgres shape and is not applied.

| Severity | Where | Evidence | Status |
| --- | --- | --- | --- |
| High | Production data | Live `GET /health` driver is `memory`. A process restart reloads `backend/data/dev-store.json`. It is not a hosted database. | Open. Do not switch drivers until a repository with the same method names exists. |
| Medium | `DATA_DRIVER=supabase` | `backend/src/store/index.js` requires `./supabase`, which is not in the repo. | Open. |
| Low | Legacy models | `backend/src/models/*.js` still call Supabase. They are unmounted. | Open. Safe while unmounted. |
