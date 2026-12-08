# Implementation plan

The work followed the existing Express and React applications instead of replacing the framework.

## Phase 1 — Audit

Inspected both frontends, the Express routes, Supabase models, and the init scripts. Recorded the architecture, the missing order and royalty model, and the security issues in `PROJECT_ARCHITECTURE.md`. Removed the obfuscated startup payload and stopped npm scripts from executing `init`.

## Phase 2 — Identity and navigation

Introduced the PublishFlow name, tagline, and a new light-first interface on the customer and staff apps. Public pages no longer require a session. Author, customer, admin, and finance navigation are separate.

## Phase 3 — Authentication and RBAC

Registration accepts only `customer` or `author`. Staff accounts are created by a super admin. Staff login rejects readers and authors. JWT cookies remain httpOnly. Login and registration are rate limited. Passwords are bcrypt hashes and are not logged.

## Phase 4 — Authors and manuscripts

Author profiles, encrypted bank and tax fields, document upload with type checks, and the manuscript workflow:

`DRAFT → SUBMITTED → UNDER_REVIEW → REVISION_REQUIRED → APPROVED → IN_PRODUCTION → PUBLISHED → ARCHIVED`

Illegal jumps return 409. Each change is stored as an event. Publishing creates the catalog book from the manuscript metadata.

## Phase 5 — Catalog and inventory

Books carry ISBN, language, publisher, paise price, stock, and publication status. Admins can create, update, and archive them. A book with orders or ledger history is archived instead of deleted. The public catalog supports search and category filters.

## Phase 6 — Royalty ledger

Server-side basis-point calculation, book-specific or author-wide agreements, and an append-only ledger. The reference example (₹500 × 100 copies × 15% = ₹7,500) is covered by `backend/test/finance.test.js`.

## Phase 7 — Payouts and payments

Authors request a payout up to the available balance. Finance moves `PENDING → APPROVED → PROCESSING → PAID`, or `REJECTED` / `FAILED`. `PAID` requires a reference and writes a negative ledger row. Razorpay verification and manual references are separate from test capture.

## Phase 8 — Orders and notifications

Checkout prices lines from the database, then creates a `PENDING` order. Stock moves only when payment is captured, inside a transaction. Refunds restore stock and post reversing royalty rows. Notifications are written for submissions, decisions, orders, and payouts.

## Phase 9 — Analytics

Admin, author, and finance dashboards aggregate the store. Empty periods are zeros computed from the data, not placeholder figures.

## Phase 10 — Tests and hardening

`backend/test/finance.test.js` and `backend/test/api.test.js` cover the royalty formula, invalid transitions, signatures, role denial, duplicate capture, refunds, and payouts. Security headers, upload checks, and generic password-reset responses are in place.

## Remaining operational work

- Local Vite dev servers proxy `/api` to the API (`VITE_API_URL=/api`) so the session cookie stays on the app origin. CORS also allows `http://127.0.0.1:5173` and `http://127.0.0.1:5174`.
- Apply `backend/sql/001_publishflow.sql` to the Supabase project and connect it with a repository that uses the same method names. The app currently runs on the transactional file store so it does not require those credentials. `DATA_DRIVER=supabase` is not implemented.
- Add Razorpay test keys to exercise the hosted checkout. Without them, `PAYMENT_MODE=test` records an explicitly labeled test capture.
- Set `EMAIL_USER` and `EMAIL_PASS` before expecting reset mail. With `ALLOW_DEV_RESET_TOKEN=true` the API can return a dev token; leave that off outside local development.
