# Testing

## Backend integration tests
MongoDB must be running. The tests use their own `atelier_test_*` databases and temporary folders.
```bash
cd backend
npm test
```
Replica-set mode (PowerShell):
```powershell
$env:TEST_TRANSACTIONS="true"; $env:TEST_MONGODB_URI="mongodb://127.0.0.1:27018/x?replicaSet=rs0"; npm test
```

## Browser tests (optional)
They **write test data** (customers, orders, a product, bank details). Use a throwaway database: point `MONGODB_URI` somewhere else, run `npm run seed`, start `npm run dev`, with SMTP blank. Then in another terminal:
```bash
cd e2e
npm run setup
# set ADMIN_EMAIL and ADMIN_PASSWORD in this terminal to match backend/.env
npm test
```

## Results from the build environment
Linux, Node 22-class runtime, MongoDB 8.0, Chromium.

| Suite | Result |
|---|---|
| Backend, standalone | 44 passed, 0 failed |
| Backend, replica set with transactions | 42 passed, 0 failed, 2 skipped (standalone-only crash recovery) |
| Browser: shopping and admin (`shop.e2e.mjs`) | 17 passed, 0 failed |
| Browser: bank transfer, reviews, returns, password reset, settings, banners (`flows.e2e.mjs`) | 7 passed, 0 failed |
| Frontend production build | succeeded |
| Clean install from the ZIP: setup, seed (32 products), backend tests, build, production start | succeeded; 0 `npm audit` findings |

## Not verified
- Running on Windows
- A real PayHere account, SMTP server, Cloudinary account or MongoDB Atlas cluster (PayHere signature checking is tested with a made-up secret)
- Browsers other than Chromium, and real phones
- Load testing or an independent security audit
- The frontend has no unit tests; it is covered by the browser tests only
