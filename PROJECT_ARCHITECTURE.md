# PublishFlow architecture

PublishFlow replaces the BookWebStore v2 product surface while keeping its three-application layout. The original repository is ISC-licensed in `backend/package.json` and had no separate LICENSE file. This document records what was here and how the publishing platform is structured now.

## What the repository was

BookWebStore v2 was three apps:

- `user-frontend`: React 18, Vite, Redux Toolkit, React Router, Tailwind, styled-components. Customer home, catalog, cart, Razorpay checkout, and order tracking. Almost every page required a login cookie.
- `admin-frontend`: the same stack on port 5174. Admin login, password reset, a user list, and book create/list screens.
- `backend`: Express 5, JWT cookies, bcrypt, Supabase (service role), Redis cart cache, Nodemailer.

Existing tables inferred from the code: `users` (`username`, `email`, `password_hash`, `role`), `books`, `book_genres`, `cart`, `password_resets`. Roles were only `user` and `admin`. There was no order, royalty, manuscript, or payout model.

## Defects found before the transformation

- `confirm-payment` trusted a payment id from the browser and never checked a Razorpay signature. The cart clear function it called (`deleteByUserId`) did not exist.
- Checkout sent a client-supplied price and opened Razorpay without a server-created order.
- Book listing required authentication, so there was no public catalog.
- `booksModel.addBook` called `supabase` without importing it.
- `GET /debug/genre-books/:genreId` exposed raw rows without authentication.
- Admin dashboard listed users without an admin-role check.
- Registration and reset code wrote passwords and reset tokens to logs.
- `backend/init`, `user-frontend/init`, and `admin-frontend/init` contained an obfuscated payload after a small directory helper, and npm scripts executed those files on every start. That payload was removed. Startup no longer runs `node init`.
- No automated tests. Monetary values were floating-point rupees. Cart price was taken from the client.

## What it is now

```text
book-store-v-2/
|-- backend/                 Express API and domain services
|   |-- sql/001_publishflow.sql
|   |-- src/domain/finance.js
|   |-- src/store/           transactional memory store
|   |-- src/services/        publishing, commerce, royalties, notifications
|   `-- test/                node:test coverage for money and workflows
|-- user-frontend/           public site, customer shop, author studio
`-- admin-frontend/          publishing desk and finance desk
```

The API is the authority for roles, manuscript transitions, prices, stock, royalties, and payment status. Both React apps are clients.

### Data

`DATA_DRIVER` defaults to `memory`. The store writes `backend/data/dev-store.json` and wraps payment, refund, manuscript, and payout changes in an in-process transaction with rollback. Tests use `STORE_PATH=:memory`.

Supabase remains the intended hosted Postgres. `backend/sql/001_publishflow.sql` is the migration. Do not set a Supabase driver until that SQL has been applied; the running repository speaks the synchronous store interface used by the memory driver.

### Money

Prices, order totals, royalties, and payouts are integer paise. A 15% royalty is `1500` basis points. `royaltyOnSale` is the only royalty formula, and it runs on the server. Ledger rows store the rate used at the time of the sale. Refunds and payouts append new rows. `reference_id` is unique, so a repeated payment callback cannot post a second royalty.

### Payments

Three modes stay distinct:

- `live` or Razorpay `test`: the server creates the Razorpay order, checks the HMAC, then fetches the payment from Razorpay and compares the amount.
- `test` capture: only when `PAYMENT_MODE=test`. The record is stored as `mode: "test"` and provider `razorpay_test`. It is not reported as a live charge.
- `manual`: finance or an admin records a reference. The ledger entry is created only after that server call.

`POST /confirm-payment` rejects browser-claimed success.

### Access control

Roles are `super_admin`, `admin`, `finance`, `author`, and `customer`. Legacy `user` is treated as `customer`. Every protected route checks the JWT on the server. Bank account numbers and tax ids are encrypted with AES-256-GCM (`BANK_ENCRYPTION_KEY`) and API responses only return the last four characters.

### Notifications

The business transaction writes the notification row after it commits. Optional Redis (`REDIS_URL`) receives a list entry on `publishflow:notifications` for later delivery. BullMQ was not added: the existing `redis` package can queue ids, and the current volume does not justify a new worker dependency. Email still uses the existing Nodemailer helper when `EMAIL_USER` and `EMAIL_PASS` are set.

### Frontends

Both apps share a paper-and-ink visual system (Fraunces and Outfit, light by default, optional dark theme). The customer app serves the public catalog and the author studio. The admin app serves editors and finance. Navigation is role-specific; the API still rejects a forged role.

### Session cookie

`token` is httpOnly, `SameSite=Strict`, path `/`, and seven days. `Secure` is set only when `NODE_ENV=production`, which is required for HTTPS and must stay off for the current local HTTP servers. The cookie has no `Domain` attribute, so it is host-only. `localhost` and `127.0.0.1` do not share it. The Vite dev servers proxy `/api` to the API so the browser stores the cookie on the page host.

Allowed browser origins are `USER_URL`, `ADMIN_URL`, `http://localhost:5173`, `http://localhost:5174`, `http://127.0.0.1:5173`, and `http://127.0.0.1:5174`. Credentials are enabled. There is no wildcard origin.

### What is not connected

MongoDB Atlas, Clerk, and Cloudflare R2 are not used by the running process. Supabase clients still exist in the old model files, and those files are not mounted. The live driver reported by `GET /health` is `memory`. Uploads are private files under `backend/uploads`, checked for PDF, PNG, JPEG, or WebP magic bytes, and limited to 5 MB.
