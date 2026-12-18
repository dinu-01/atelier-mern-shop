# Setup and deployment

Basic local installation is in the [README](../README.md).

## Environment variables (`backend/.env`)
| Variable | Purpose |
|---|---|
| `PORT`, `NODE_ENV` | API port (5000) and mode |
| `MONGODB_URI` | Default `mongodb://127.0.0.1:27017/atelier_shop` |
| `MONGODB_TRANSACTIONS` | `true` only with a replica set or Atlas |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Required, 32+ characters, different |
| `JWT_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | Token lifetimes (15m, 7d) |
| `CLIENT_URL` | Allowed website origin(s), comma separated |
| `PUBLIC_API_URL` | Public HTTPS address of the API (needed for PayHere) |
| `UPLOAD_PROVIDER`, `UPLOAD_DIR`, `MAX_FILE_SIZE_MB` | Image storage |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Used by `npm run seed` to create the first admin |
| `SMTP_*` | Outgoing email |
| `CLOUDINARY_*` | Cloud image storage |
| `PAYHERE_*` | Online payments |
| `SERVE_CLIENT`, `TRUST_PROXY` | Production hosting |

Frontend (`frontend/.env`): `VITE_API_URL`, `VITE_BACKEND_URL`.

## Seeding
`npm run seed` adds only what is missing. It never deletes customers, products or orders, and it does not change an existing admin's password.

## MongoDB Atlas or a replica set (optional)
Put the connection string in `MONGODB_URI`. To use multi-document transactions, also set `MONGODB_TRANSACTIONS=true`:

```
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster.example.mongodb.net/atelier_shop
MONGODB_TRANSACTIONS=true
```
Self-hosted: `mongod --replSet rs0`, run `rs.initiate()` once, and add `?replicaSet=rs0` to the URI. The server refuses to start if transactions are on but the database is standalone.

## Email (SMTP)
Set `SMTP_HOST`, `SMTP_PORT` (usually 587), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, then restart.

## PayHere
1. Get a merchant ID and secret (start with a sandbox account).
2. Set `PAYHERE_MERCHANT_ID`, `PAYHERE_MERCHANT_SECRET`, `PAYHERE_SANDBOX=true`.
3. `PUBLIC_API_URL` must be a public HTTPS address so PayHere can call `/api/payments/payhere/notify`. It cannot reach `localhost`; use a tunnel for local trials.
4. Enable PayHere in Admin → Settings.

An order is marked paid only after the signed notification matches the merchant, amount and currency. Unpaid PayHere orders are cancelled after one hour and their stock released. Card details never touch this server.

## Cloudinary
Set `UPLOAD_PROVIDER=cloudinary` and the three `CLOUDINARY_*` values. Images already stored locally are not moved.

## Production build (one server)
1. In `frontend/.env` set `VITE_API_URL=/api` and leave `VITE_BACKEND_URL=` empty.
2. `npm run setup`, then `npm run build`.
3. In `backend/.env`: `NODE_ENV=production`, `SERVE_CLIENT=true`, `CLIENT_URL=https://your-domain`, `PUBLIC_API_URL=https://your-domain`, and `TRUST_PROXY=1` behind one reverse proxy.
4. `npm start`.

Serve it over HTTPS: the sign-in cookie is marked Secure in production. Back up the database, `backend/uploads/` and `backend/uploads-private/` (payment receipts) together.

## Maintenance
The server repairs interrupted checkouts every minute. `npm run reconcile --prefix backend` runs the same repair by hand.
