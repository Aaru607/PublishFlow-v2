# PublishFlow API

Base URL: `http://localhost:5000`. Authenticated calls send the httpOnly `token` cookie (`credentials: 'include'`). Errors use `{ "message": "..." }`. List endpoints return `{ items, page, limit, total }` unless noted. Amounts are integer paise.

## Session

| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| POST | `/register` | public | `{ username, email, password, role }` role is `customer` or `author` |
| POST | `/login` | public | readers and authors |
| POST | `/admin/login` | public | `admin`, `finance`, `super_admin` only |
| POST | `/logout` | any session | clears the cookie |
| GET | `/me` | any session | user and author profile without secrets |
| POST | `/admin/forgot-password` | public | always returns a generic message |
| POST | `/admin/reset-password` | public | `{ token, newPassword }` |
| POST | `/staff` | super admin | creates `admin` or `finance` |

## Catalog and cart

| Method | Path | Who |
| --- | --- | --- |
| GET | `/categories` | public |
| POST | `/categories` | admin |
| GET | `/books` | public; staff see unpublished rows. Query: `q`, `categoryId`, `authorUserId`, `status`, `lowStock`, `page`, `limit` |
| GET | `/books/:id` | public for published books |
| POST | `/admin/books` | admin |
| PATCH | `/admin/books/:id` | admin |
| DELETE | `/admin/books/:id` | admin; archives the book when it has history |
| GET | `/cart` | customer, author |
| POST | `/add-to-cart` | customer, author. Body `{ bookId, quantity }`. Price is ignored |
| DELETE | `/cart/:bookId` | customer, author |

## Orders and payments

| Method | Path | Who | Notes |
| --- | --- | --- | --- |
| POST | `/orders` | customer, author | `{ shipping: { name, line1, city, postalCode, phone } }` |
| GET | `/orders` | owner or staff | |
| GET | `/orders/:id` | owner or staff | includes payment summaries, not secrets |
| GET | `/orders/:id/invoice` | owner or staff | |
| POST | `/orders/:id/status` | owner can cancel a pending order; admin moves fulfillment | |
| POST | `/orders/:id/refund` | admin, finance | restoring stock and royalty reversals |
| GET | `/payments/config` | session | tells the client whether Razorpay or test capture is enabled |
| POST | `/payments/razorpay/order` | customer | creates a Razorpay order or 503 if keys are missing |
| POST | `/payments/verify` | customer | signature plus a server fetch of the Razorpay payment |
| POST | `/payments/test-capture` | customer | only when `PAYMENT_MODE=test`; labeled `mode: "test"` |
| POST | `/payments/manual` | finance, admin | `{ orderId, reference }` |
| POST | `/confirm-payment` | session | always 400. Browser success is not accepted |

## Authors and manuscripts

| Method | Path | Who |
| --- | --- | --- |
| GET | `/authors` | admin, finance |
| GET | `/authors/me` | author |
| PATCH | `/authors/me` | author. Bank and tax values are encrypted |
| POST | `/authors/me/documents` | author. PDF, PNG, JPEG, or WebP data URL, max 5 MB |
| GET | `/authors/:id` | the author or staff |
| PATCH | `/authors/:id/verification` | admin |
| GET | `/files/:id` | owner or staff |
| POST | `/manuscripts` | author |
| GET | `/manuscripts` | author sees their own; admin sees all |
| GET | `/manuscripts/:id` | includes `allowedTransitions` and visible events |
| PATCH | `/manuscripts/:id` | author, only in draft or revision |
| POST | `/manuscripts/:id/transition` | author or admin, validated transition |

## Royalties and payouts

| Method | Path | Who |
| --- | --- | --- |
| POST | `/royalty-agreements` | admin. `{ authorId, bookId?, rateBps, effectiveFrom }` |
| GET | `/royalty-agreements` | author, admin, finance |
| GET | `/royalties/ledger` | author sees their rows; finance and admin see the ledger |
| GET | `/royalties/statements` | monthly totals |
| GET | `/royalties/balance` | available, reserved, and net paise |
| POST | `/payouts` | author |
| GET | `/payouts` | author or finance |
| POST | `/payouts/:id/transition` | finance or admin. `PAID` requires `reference` |

## Analytics, settings, audit

| Method | Path | Who |
| --- | --- | --- |
| GET | `/analytics/admin` | admin. Optional `from` and `to` |
| GET | `/analytics/author` | author |
| GET | `/analytics/finance` | finance, admin |
| GET | `/notifications` | the signed-in user |
| POST | `/notifications/:id/read` | owner |
| GET | `/settings` | admin, finance |
| PATCH | `/settings` | super admin |
| GET | `/audit` | admin |
| GET | `/health` | public |

A duplicate payment capture returns `{ duplicate: true }` and does not post another royalty row.
