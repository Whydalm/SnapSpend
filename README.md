# SnapSpend

SnapSpend is a web app for tracking expenses. Create an account, record receipts in CAD, search your history, and review monthly totals by category.

[Cloud deployment](docs/cloud_deployment.md) · [HTTP API](docs/api.md) · [File guide](docs/project_structure.md)

The frontend uses React 19 with JSX and CSS. esbuild bundles the browser code. Express 5 serves the frontend and API. PostgreSQL stores user data and attachments. OCR and PDF processing run on the app server.

## Run locally

Use Node.js 24 or later, pnpm and a running PostgreSQL server. The project was tested with PostgreSQL 17.12.

For a fresh installation, create separate databases for the app and tests. Run these commands once in `psql` as a PostgreSQL administrator. The password prompts keep credentials out of command history.

```sql
CREATE ROLE snapspend LOGIN;
\password snapspend
CREATE DATABASE snapspend OWNER snapspend;
REVOKE ALL ON DATABASE snapspend FROM PUBLIC;
CREATE ROLE snapspend_test LOGIN;
\password snapspend_test
CREATE DATABASE snapspend_test OWNER snapspend_test;
REVOKE ALL ON DATABASE snapspend_test FROM PUBLIC;
```

From the project root, install dependencies and create the local configuration if it does not exist.

```powershell
pnpm install --frozen-lockfile
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Set `DATABASE_URL` and `TEST_DATABASE_URL` in `.env` with the respective passwords. Percent-encode special characters in URL credentials. Keep this file private. For an existing portable Windows installation, you can set `SNAPSPEND_PG_ROOT` to the directory containing `pgsql/bin/pg_ctl.exe` and the initialized `cluster/` directory. This lets `pnpm start` start the local database if needed. Leave it unset for a service or remote database.

Run `pnpm start` and open [SnapSpend](http://127.0.0.1:3000). The start command builds the React frontend and launches Express. The app creates its tables on startup. To change the local port, set `$env:PORT` before starting the server.

### One-time import from SQLite

Skip this step for new installations and databases already migrated. Stop the old app, back up its SQLite database and start PostgreSQL. Point `DATABASE_URL` at an empty database. Run `pnpm db:import` to read `data/snapspend.sqlite`, or pass the path to a version 2 snapshot as the last argument. Start the new app after the import succeeds.

The importer opens the source read-only, checks integrity and refuses to overwrite existing records. It compares every copied row, including file bytes and previews, before committing. A failure rolls back the import. Legacy category allocations are preserved when present. Subsequent changes are stored only in PostgreSQL.

## Project structure

The [file guide](docs/project_structure.md) links each feature to its browser code, server handler, and tests. Edit the React components in `frontend/scripts/`. The `.js` files in that folder support JSX. Run `pnpm build` after changes and reload the browser. The generated `frontend/dist/main.js` is ignored by Git. Docker builds it from source in a separate stage.

| Path | Contents |
| --- | --- |
| [server.js](server.js) | Starts Express in local or public mode |
| [deploy/](deploy/) | Cloud package, Docker Compose, PostgreSQL initialization and HTTPS proxy |
| [checks/](checks/) | Chrome accessibility and responsive layout checks |
| [frontend/](frontend/) | HTML, browser scripts, styles, and fonts |
| [backend/server/](backend/server/) | Express 5 routing, request checks, error handling and public files |
| [backend/routes/](backend/routes/) | API handlers for accounts, categories, receipts, budgets, and reports |
| [backend/security/](backend/security/) | Turnstile verification |
| [backend/ocr/](backend/ocr/) | PDF and image processing, text recognition, and receipt parsing |
| [backend/reports/](backend/reports/) | Monthly summaries and CSV generation |
| [db/](db/) | PostgreSQL pool, schema, default categories and one-time SQLite import |
| `data/` | Local backups, logs and temporary deployment files. Excluded from Git. |
| [tests/](tests/) | Tests grouped by feature with shared fixtures |

## Run the tests

```powershell
pnpm test
```

Start PostgreSQL before running tests. Each database test creates and drops its own schema in the separate database specified by `TEST_DATABASE_URL`. Tests use local HTTP servers. They check receipt edits, monthly totals, CSV exports, access across accounts, and session revocation.

For the browser suite, install Chrome or set `CHROME_PATH` to a Chromium executable and run `pnpm check:browser`. It uses Playwright and axe-core against an isolated test schema. The Turnstile client and verification response are simulated. It exercises registration, login, keyboard focus, dialogs, receipt entry, PDF scanning, both CSV downloads, category edits, themes, budgets and layout at 320, 390, 768 and 1280 pixels. Automated checks do not replace a screen reader review or a real-device test.

## Cloud deployment

Run `pnpm package:cloud` to create `data/snapspend-cloud.tar.gz` without local credentials or user records. Follow the [Azure instructions](docs/cloud_deployment.md) for DNS, Docker Compose, the database, Turnstile and HTTPS. The public configuration requires `PUBLIC_ORIGIN` and live widget keys. The Docker image sets `NODE_ENV=production`. Use the provided private network and Caddy proxy.

## Bot verification

SnapSpend supports [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/get-started/) for both sign-in and sign-up. Create a Managed widget, add the hostname you use to open SnapSpend, and open `.env`. Set `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` and restart the server. The site key is sent to the browser. Keep the secret in `.env`, which Git ignores.

For a local preview of the widget, set `TURNSTILE_MODE=test` before starting the server. This uses Cloudflare's [public test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/), which accept test tokens. Remove the test setting to use your configured widget. With empty keys and no test mode, local development runs without verification. Never publish a local test server.

## Current scope

The prototype includes registration, sign-in and sign-out, default and custom categories, manual receipt entry, a filterable receipt history, and a monthly dashboard. The current app uses server-side sessions. The original design proposed React and JWTs.

In **Overview**, choose **Set budget** to enter a monthly limit in CAD. The same limit applies to each month. The budget card shows spending for the selected month and the amount left or over budget. Choose **Edit budget** to change or remove the limit.

After signing in, use **Settings** to view your name and email or change your email or password. Both changes require your current password. Changing your password signs out other sessions. You can also choose a theme and text size or sign out. The default screen is Overview. Appearance preferences are stored in the browser and apply to the sign-in and sign-up screens.

In **Receipts**, select **Add receipt** for manual entry. Use **Add item** when creating or editing a receipt to record an item's name, quantity, and unit price. Open **View items** in the receipt history to see the item subtotal. The receipt total remains a separate field so it can include taxes or discounts.

## Compare monthly spending

**Overview → Monthly comparison** shows the selected month and the previous five calendar months. Select a bar to change the report month. Open **Totals by category** for the exact amounts in CAD. The comparison uses all receipts recorded for each month, including the current month to date. If the previous month has no receipts, the dashboard omits the percentage change.

## Scan a receipt

In **Receipts**, choose **Scan receipt** to fill in a draft before saving. You can attach a JPEG, PNG or PDF up to 5 MiB. PDFs must have at most five pages and open without a password. Use one receipt per file. Review names, dates, prices and quantities, then choose **Save receipt** to store the receipt and its file together.

For a saved receipt, use **Add file** in the history, then **View photo** or **View PDF**. The PDF preview shows the first page. **Download PDF** retrieves the original. Removing a file keeps the receipt. Deleting a receipt removes its attachment.

**Read text** scans an existing attachment. PDF.js reads embedded text and renders scanned pages for English OCR with Tesseract.js. Difficult photos get a second pass with local contrast correction and, when product codes line up, a closer look at the item rows. Processing runs on the application server.

When the scanner finds a likely merchant, date, total, or item with a readable price, **Review suggested details** opens a draft for you to check. Item suggestions populate receipts with no saved items. Your existing values remain wherever the scan has no suggestion. Expand **Recognized text** to compare the suggestions with the extracted text. Changes apply only after **Save changes**.

`POST /api/receipts/scan` accepts the file bytes and its MIME type for a draft. `POST /api/receipts/:id/scan` reads a saved attachment. Both return `{ text, confidence, fields, items }`. The `fields` object contains `merchant`, `purchaseDate` (YYYY-MM-DD), and `amount` (decimal CAD string). Missing or ambiguous fields are `null`. Each suggested item includes `name`, `quantity`, and `unitPriceCents`. Both endpoints require an active session. One scan runs at a time per server, with a 45-second timeout.

## Export receipts

In **Overview**, select a month and choose **Export CSV** beside **Spending by category**. In **Receipts → Receipt history**, use the search field for a merchant or open **Filters** for category and purchase dates. Use **Export CSV** to download the results. Both dates are inclusive. You can leave either date blank. Export applies the filters you entered.

The UTF-8 CSV includes one row per item. A receipt without items still has one row. Sum **Receipt total (CAD)** to get actual spending, including taxes and discounts. This column is filled only on the first row of each receipt. **Line total (CAD)** is the quantity times the unit price.

`GET /api/reports/export` accepts the same optional `from` and `to` (YYYY-MM-DD), `search`, and `category` (ID) filters as `GET /api/receipts`. Both endpoints require an active session and return only the signed-in user's receipts.
