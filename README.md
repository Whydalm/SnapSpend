# SnapSpend

SnapSpend is a local expense tracker. Create an account, record receipts in CAD, search your history, and review monthly totals by category.

## Run locally

Install Node.js 24 or later and pnpm. Install the dependencies before the first run.

```powershell
pnpm install --frozen-lockfile
node server.mjs
```

Open [SnapSpend](http://127.0.0.1:3000). The app stores accounts, categories, and receipts in `data/snapspend.sqlite`. To use a different port, set `$env:PORT` before starting the server. The server listens on your own computer.

## Project structure

| Path | Contents |
| --- | --- |
| `server.mjs` | Starts the local web server |
| `frontend/` | Page markup, browser scripts, styles, and local fonts with licenses |
| `backend/http_server.mjs` | HTTP routing and frontend asset delivery |
| `backend/routes/` | API handlers for accounts, categories, receipts, budgets, and reports |
| `backend/ocr/` | Receipt recognition, the Tesseract worker, and extraction of receipt fields |
| `db/database.mjs` | SQLite schema and database setup |
| `data/` | Local SQLite file created when the app runs |
| `test/` | Integration tests, receipt parser tests, and a sample receipt |

## Run the integration test

```powershell
node --test
```

The tests use local HTTP servers and in-memory databases. They check receipt edits, monthly totals, CSV exports, access across accounts, and session revocation.

## Bot verification

SnapSpend supports [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/) for both sign-in and sign-up. Create a Managed widget, add the hostname you use to open SnapSpend, and copy `.env.example` to `.env`. Set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` and restart the server. The site key is sent to the browser. Keep the secret in `.env`, which Git ignores.

For a local preview of the widget, set `TURNSTILE_MODE=test` before starting the server. This uses Cloudflare's [public test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/), which accept test tokens. Remove the test setting to use your configured widget. With empty keys and no test mode, local development runs without verification.

## Current scope

The prototype includes registration, sign-in and sign-out, default and custom categories, manual receipt entry, a filterable receipt history, and a monthly dashboard. It uses browser JavaScript, Node.js HTTP, SQLite, and server-side cookie sessions. The October 1 design proposed React, Express, PostgreSQL, JWTs, and Azure.

Under **Overview**, use **Plan by category** to set spending amounts in CAD for the categories you choose. Their sum becomes the recurring monthly limit. The optional work and income questions help compare the plan with your income in the browser. Only spending limits are saved. The budget card compares overall and category limits with receipts for the selected month. Use **Set budget** to enter an overall limit directly or calculate one from income and a savings target.

After signing up, you can set your first category plan or skip to Overview and set it up later.

After signing in, use **Settings** to view your name and email or change your email or password. Both changes require your current password. Changing your password signs out other sessions. You can also choose a theme, font, text size, and start page. Appearance preferences are stored in the browser and apply to the sign-in and sign-up screens.

Use **Add item** when creating or editing a receipt to record an item's name, quantity, and unit price. Open **View items** in the receipt history to see the item subtotal. The receipt total remains a separate field so it can include taxes or discounts.

Use **Add photo** in the receipt history to attach a JPEG or PNG up to 5 MiB. **View photo** opens the attachment and lets you remove it. After removal, the upload form is available again. SnapSpend stores attachments in SQLite and removes them when the receipt is deleted.

Choose **View photo**, then **Read text** to recognize English text from an attached receipt. Tesseract.js and its English model are installed with the dependencies, so scanning runs locally without downloading models or sending photos to an OCR service.

When the scanner finds a likely merchant, date, total, or item with a readable price, **Review suggested details** opens a draft for you to check. Item suggestions populate receipts with no saved items. Your existing values remain wherever the scan has no suggestion. Expand **Recognized text** to compare the suggestions with the extracted text. Changes apply only after **Save changes**.

The scan API is `POST /api/receipts/:id/scan` and returns `{ text, confidence, fields, items }`. The `fields` object contains `merchant`, `purchaseDate` (YYYY-MM-DD), and `amount` (decimal CAD string). Missing or ambiguous fields are `null`. Each suggested item includes `name`, `quantity`, and `unitPriceCents`. The endpoint requires the receipt owner's active session and an attached image. One scan runs at a time per server, with a 45-second timeout. Empty images return empty text. Unreadable images can be replaced or retried.

## Export receipts

In **Overview**, select a month and choose **Export CSV** beside **Spending by category**. In **Receipts → Receipt history**, choose **Export CSV** to download all receipts or narrow the list by merchant, category, and purchase dates. Both dates are inclusive. You can leave either date blank. Export applies the filters you entered.

The UTF-8 CSV includes one row per item. A receipt without items still has one row. Sum **Receipt total (CAD)** to get actual spending, including taxes and discounts. This column is filled only on the first row of each receipt. **Line total (CAD)** is the quantity times the unit price.

`GET /api/reports/export` accepts the same optional `from` and `to` (YYYY-MM-DD), `search`, and `category` (ID) filters as `GET /api/receipts`. Both endpoints require an active session and return only the signed-in user's receipts.
