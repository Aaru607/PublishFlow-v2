# Database design

Monetary columns are integer paise. Timestamps are ISO-8601 strings in the file store and `timestamptz` in Postgres. The Postgres shape is `backend/sql/001_publishflow.sql`. The running development store is `backend/data/dev-store.json` (gitignored).

## Entities

| Entity | Purpose | Important constraints |
| --- | --- | --- |
| users | Accounts and roles | unique email and username |
| author_profiles | Public profile plus encrypted bank and tax fields | one row per author; API never returns the ciphertext |
| categories | Catalog taxonomy | unique slug |
| books | Sellable catalog and inventory | unique ISBN when present; `price_paise` and `stock` are integers |
| manuscripts | Submission package | status is one of the workflow states |
| manuscript_events | Append-only status history | `visibility` is `author` or `internal` |
| royalty_agreements | Rate in basis points, optional book id, effective window | rate is 0–10000; old rows are not rewritten |
| orders | Customer order and embedded line items | status workflow; items store the price captured at checkout |
| payments | Provider record | unique `provider_payment_id`; `mode` is `test`, `live`, or `manual` |
| royalty_ledger | Append-only financial entries | unique `reference_id` (`sale:`, `refund:`, `payout:`) |
| payout_requests | Author withdrawal | amount must be positive and within the available balance |
| payout_events | Payout status history | one row per decision |
| notifications | In-app messages | separate from the payment transaction |
| audit_logs | Sensitive actions | actor, action, entity, metadata |
| password_resets | Staff reset | token is stored as a SHA-256 hash and expires in 15 minutes |

`cart` stays a short-lived per-user list. It is not an order. Redis is optional and only mirrors notification ids.

## Ledger rules

- A sale row is written only after a captured payment, using the agreement in force at that moment.
- The same `sale:{paymentId}:{bookId}` reference cannot be inserted twice.
- A refund writes `refund:{paymentId}:{bookId}` for the original amount and rate. It does not edit the sale row.
- A paid payout writes `payout:{payoutId}` as a negative amount. Rejected and failed payouts do not touch the ledger, so the reserved balance is released.
- Available balance is the ledger sum minus payouts still in `PENDING`, `APPROVED`, or `PROCESSING`.

## Compatibility

Existing BookWebStore `users.role` values of `user` are treated as customers. Existing `books.price` can be copied into `price_paise` with `round(price * 100)` when you apply the SQL by hand. New PublishFlow rows always write `price_paise` and do not use floats.

## Transactions

The memory driver clones state, runs the payment, refund, manuscript, or payout change, and restores the clone if anything throws. Postgres should use a transaction around the same steps once the Supabase repository is connected. Unique indexes on payment ids and ledger references are the duplicate guard in both designs.
