# PublishFlow

Empowering authors. Simplifying publishing.

PublishFlow is a publishing desk for manuscript review, book inventory, customer orders, royalty accounting, and author payouts. It is the next product built on the BookWebStore v2 codebase (customer app, admin app, and Express API). The original ISC license declaration in `backend/package.json` is unchanged. There was no separate LICENSE file in the repository.

## Applications

- `user-frontend` — public catalog, customer checkout, and the author studio (`http://localhost:5173`)
- `admin-frontend` — editor and finance desks (`http://localhost:5174`)
- `backend` — API on `http://localhost:5000`

Read `PROJECT_ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md`, `DATABASE_DESIGN.md`, and `API_DOCUMENTATION.md` for the audit and the current design.

## Run it locally

Node.js 18 or newer.

```bash
cd backend && npm install
cd ../user-frontend && npm install
cd ../admin-frontend && npm install
```

Create `backend/.env` from `backend/.env.example`. The API runs without Supabase or Razorpay. It keeps data in `backend/data/dev-store.json`.

```bash
cd backend && npm start
cd user-frontend && npm run dev
cd admin-frontend && npm run dev
```

Local Vite servers proxy `/api` to `http://localhost:5000` (`VITE_API_URL=/api` in `.env.development`), so the session cookie stays on the app origin. A production build calls `http://localhost:5000` unless `VITE_API_URL` is set. Do not commit secret `.env` files.

### Demo accounts

Set `SEED_DEMO=true` and a `DEMO_PASSWORD` of at least 8 characters, then start the API once. It creates:

| Email | Role |
| --- | --- |
| ada@publishflow.local | super admin |
| mira@publishflow.local | admin |
| ravi@publishflow.local | finance |
| leela@publishflow.local | author |
| kabir@publishflow.local | customer |

You can also register a customer or author from the storefront. Staff accounts are created by a super admin.

## Payments

- With `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`, checkout creates a Razorpay order and the API verifies the signature and the payment resource.
- With `PAYMENT_MODE=test` and no keys, checkout can record a payment explicitly marked `test`. That is not a live charge.
- Finance can record a manual payment with a reference.

`POST /confirm-payment` no longer accepts a success flag from the browser.

## Royalty math

Amounts are integer paise. A ₹500 book, 100 copies, and a 15% agreement (1500 basis points) posts ₹50,000 gross and ₹7,500 royalty. Refunds add a reversing ledger row and do not edit the original sale.

## Tests

```bash
cd backend && npm test
```

## Production notes

Apply `backend/sql/001_publishflow.sql` before using Supabase for the new tables. Set a long `JWT_SECRET` and `BANK_ENCRYPTION_KEY`. Keep `PAYMENT_MODE` off `test` when real keys are in use. Set `USER_URL` and `ADMIN_URL` to the deployed frontends. Build each frontend with `npm run build`.
