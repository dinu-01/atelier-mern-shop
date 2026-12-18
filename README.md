# ATELIER — Fashion & Lifestyle

A MERN clothing store: customer website plus a separate admin dashboard.
React + Vite + Tailwind + Redux Toolkit · Node + Express · MongoDB + Mongoose.

## You need
- Node.js 20.19 or newer (an LTS release) with npm
- MongoDB Community Server, running as usual on `127.0.0.1:27017` (standalone is fine)
- MongoDB Compass (optional, to look at the data)
- VS Code or IntelliJ IDEA

No Docker, Atlas or replica set is needed, and your MongoDB installation is not changed.

## Install and run (Windows, PowerShell or Command Prompt)

Unzip, open a terminal in the `atelier-mern-shop` folder, then:

```bash
npm run setup
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
```
(macOS / Linux: use `cp` and forward slashes.)

Open `backend\.env` and fill in three values:

- `JWT_SECRET` and `JWT_REFRESH_SECRET`: two different long random strings. Run this twice:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- `ADMIN_PASSWORD`: 10+ characters with an upper-case letter, a lower-case letter, a number and a symbol. Change `ADMIN_EMAIL` too if you like.

Then load the sample shop and start both servers:

```bash
npm run seed
npm run dev
```

| What | Address |
|---|---|
| Shop | http://localhost:5173 |
| Admin | http://localhost:5173/admin/login |
| API | http://localhost:5000/api |

Sign in to the admin with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Customers register on the website.

You can also run each side in its own terminal: `cd backend` → `npm install` → `npm run seed` → `npm run dev`, and `cd frontend` → `npm install` → `npm run dev`.

## Virtual showroom
The Home page includes the adapted Three.js gallery with actual published men’s products. See [docs/SHOWROOM.md](docs/SHOWROOM.md) for setup, controls, and image requirements. If using an existing store, copy its environment and upload folders and do not run seed.

## Before you use it for a real business
- **Settings** in the admin: replace the sample phone, address, email and policy texts, add your bank account (bank transfer stays hidden until you do), upload your logo.
- The sample product pictures are simple generated illustrations. Upload real photographs.
- Sample coupons `WELCOME10` and `SAVE1000`, and sample delivery fees, are there to edit or remove.
- Email, online payment and cloud image storage are off until configured. See [docs/SETUP.md](docs/SETUP.md).

## Forgot password without an email server
While SMTP is blank, no email is sent. The message (with the reset link) is written to `backend/.dev-mail/`. Open the newest file.

## Common problems
| Message | Fix |
|---|---|
| `Could not start ... ECONNREFUSED` | Start the "MongoDB Server" service (Windows → Services). |
| `Invalid configuration (backend/.env)` | Fill in the JWT secrets as above. |
| Port 5000 or 5173 in use | Change `PORT` in `backend\.env` and both URLs in `frontend\.env`. |

## Documentation
[Setup and production](docs/SETUP.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Testing](docs/TESTING.md) · Postman collection in `postman/`
