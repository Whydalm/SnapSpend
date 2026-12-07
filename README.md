# SnapSpend

SnapSpend is a local expense tracker. Create an account, record receipts in CAD, search your history, and review monthly totals by category.

## Run locally

Install Node.js 24 or later and pnpm. Install the dependencies before the first run.

```powershell
pnpm install --frozen-lockfile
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

Choose **View photo**, then **Read text** to recognize English text from an attached receipt. Tesseract.js and its English model are installed with the dependencies, so scanning runs locally without downloading models or sending photos to an OCR service. A scan returns text for comparison with the photo. Merchant, date, and total are still entered through the receipt form.

The scan API is `POST /api/receipts/:id/scan` and returns `{ text, confidence }`. It requires the receipt owner's active session and an attached image. One scan runs at a time per server, with a 45-second timeout. Empty images return empty text. Unreadable images return an error and can be replaced or retried.

The next milestone is extracting receipt fields from the recognized text and letting users correct them before saving. Line items, automatic categorization, and CSV export are future work.
