# SnapSpend

SnapSpend is a local expense tracker. Create an account, record receipts in CAD, search your history, and review monthly totals by category.

## Run locally

Install Node.js 24 or later. The application uses built-in modules and has no package dependencies.

```powershell
node server.mjs
```

Open [SnapSpend](http://127.0.0.1:3000). The app stores accounts, categories, and receipts in `data/snapspend.sqlite`. To use a different port, set `$env:PORT` before starting the server. The server listens on your own computer.

## Run the integration test

```powershell
node --test
```

The test starts an HTTP server on a free local port and uses an in-memory database. It verifies receipt edits, monthly totals, access across accounts, and session revocation.

## Current scope

The prototype includes registration, sign-in and sign-out, default and custom categories, manual receipt entry, a filterable receipt history, and a monthly dashboard. It uses browser JavaScript, Node.js HTTP, SQLite, and server-side cookie sessions. The October 1 design proposed React, Express, PostgreSQL, JWTs, and Azure.

Use **Add photo** in the receipt history to attach a JPEG or PNG up to 5 MiB. **View photo** opens the attachment and lets you replace or remove it. SnapSpend stores attachments in SQLite and removes them when the receipt is deleted.

The next milestone is extracting receipt fields with OCR and letting users review them. Line items, automatic categorization, and CSV export are future work.
