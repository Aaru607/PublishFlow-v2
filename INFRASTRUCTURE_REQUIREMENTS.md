# Infrastructure requirements

Nothing below is connected to the running API. Do not commit real values. `backend/.env` does not exist. Placeholders are in `backend/.env.example`.

## MongoDB Atlas

The screenshots show an Atlas project named `publishflow-dev`, a database user, and a Node.js connection string. The application code does not import `mongodb` or `mongoose`. `GET /health` reports `memory`.

The password in the screenshot is exposed. Rotate that user in Atlas. After rotation, put the new URI only in `backend/.env`:

```text
MONGODB_URI=
MONGODB_DB=publishflow
```

Integration work, not done in this pass:

1. Add the official MongoDB driver only when the store is being implemented.
2. Write a store module with the same method names as `backend/src/store/memory.js`, including transactions around payment, royalty, and stock changes.
3. Unique indexes for user email, payment provider id, and royalty `reference_id`.
4. Do not set a new `DATA_DRIVER` until those methods exist. The current process must stay on `memory`.

`backend/sql/001_publishflow.sql` remains the Postgres/Supabase shape if that host is chosen instead. `DATA_DRIVER=supabase` currently fails because `backend/src/store/supabase.js` is missing.

## Cloudflare R2

Uploads are local. `backend/src/services/files.js` accepts a base64 data URL, checks PDF/PNG/JPEG/WebP magic bytes, rejects files over 5 MB, and writes a UUID name under `backend/uploads`. `GET /files/:id` requires a logged-in user.

R2 is not implemented and no R2 client is installed. When it is added, use these backend-only variables:

```text
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
R2_ENDPOINT=
```

Implementation tasks:

- Private bucket. No public object URL.
- S3-compatible client on the server only. The frontend keeps sending the file to the API.
- Object keys stay random UUIDs plus the checked extension.
- Downloads go through the existing authorized file route, using a short-lived signed URL or a server stream.
- Deletes happen only after the same authorization check as the download.
- If the R2 variables are missing, keep the local disk path. Do not report a fake upload as stored in R2.

## Other services

| Service | Required for launch | Status |
| --- | --- | --- |
| JWT and bank encryption keys | Yes | Present in the running process environment, not in a file |
| Razorpay | Yes for hosted checkout | Code exists. Keys are empty. Test capture is on. |
| Redis | No | Optional notification list when `REDIS_URL` is set. Not set now. BullMQ is not installed. |
| Email | Yes for password reset mail | `EMAIL_USER` and `EMAIL_PASS` empty |
| Clerk | No | Do not add. Cookie sessions are the auth system. |

## Deployment notes

- Serve the storefront and desk on the exact origins listed in CORS. Credentials stay on. Do not use a wildcard.
- Set `NODE_ENV=production` so the cookie is `Secure`.
- Set `PAYMENT_MODE` to a non-test value.
- Keep `ALLOW_DEV_RESET_TOKEN=false`.
