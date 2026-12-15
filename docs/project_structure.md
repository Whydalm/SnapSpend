# SnapSpend file guide

Follow the [PostgreSQL setup](../README.md#run-locally), then run `pnpm start` from the project root and open [SnapSpend](http://127.0.0.1:3000). Run `pnpm test` to check the application with isolated PostgreSQL schemas.

## Start here

1. [server.js](../server.js) reads the local configuration and starts the HTTP server.
2. [http_server.js](../backend/server/http_server.js) creates the Express application, applies the [request policy](../backend/security/request_policy.js), mounts the API router at `/api` and handles errors. [public_assets.js](../backend/server/public_assets.js) lists the browser files the server can deliver. [http_helpers.js](../backend/server/http_helpers.js) reads size-limited request bodies and sends JSON responses.
3. [index.html](../frontend/index.html) provides the React root and the public Turnstile configuration. [appearance_settings.js](../frontend/scripts/settings/appearance_settings.js) applies saved display preferences before React renders.
4. [main.js](../frontend/scripts/main.js) mounts the React app, checks the current session and renders either the authentication form or the dashboard. Signing out unmounts the dashboard and cancels its pending requests.
5. [Workspace](../frontend/scripts/shared/workspace.js) provides the React context and `useQuery` hook. Updates trigger a refresh of the summary and history. Switching months or filters cancels stale requests.

## Deployment and verification

- [Deployment guide](cloud_deployment.md) covers the [archive builder](../deploy/package.js), [Docker image](../Dockerfile), [Compose services](../deploy/compose.yaml), [database role](../deploy/init.sql), [Caddy proxy](../deploy/Caddyfile) and [startup script](../deploy/start.sh).
- [API reference](api.md) describes the authenticated endpoints and file uploads. [Turnstile](../backend/security/cloudflare_turnstile.js) checks the hostname, action and verification result for public authentication.
- [Production tests](../tests/server/production.test.js) simulate HTTPS proxy requests, test the rate limit and check production configuration. [Browser checks](../checks/browser.js) use Chrome and axe-core with a simulated verification widget.

## Find a feature

| Feature | Browser | Server |
| --- | --- | --- |
| Sign in and register | [Sign in](../frontend/scripts/authentication/sign_in.js), [sign up](../frontend/scripts/authentication/sign_up.js) | [Accounts and sessions](../backend/routes/authentication_routes.js) |
| Bot verification | [Widget](../frontend/scripts/authentication/bot_verification.js) | [Turnstile](../backend/security/cloudflare_turnstile.js) |
| Settings | [Profile and password](../frontend/scripts/settings/account_settings.js), [appearance](../frontend/scripts/settings/appearance_settings.js) | [Account updates](../backend/routes/authentication_routes.js) |
| Monthly overview | [Summary](../frontend/scripts/overview/spending_overview.js), [calendar](../frontend/scripts/overview/month_calendar.js), [chart](../frontend/scripts/overview/spending_chart.js), [comparison](../frontend/scripts/overview/monthly_comparison.js) | [Report routes](../backend/routes/report_routes.js), [monthly totals](../backend/reports/monthly_summary.js) |
| Budget | [Planner](../frontend/scripts/budget/budget_planner.js), [progress](../frontend/scripts/budget/budget_progress.js) | [Budget routes](../backend/routes/budget_routes.js) |
| Categories | [Category manager](../frontend/scripts/categories/category_manager.js) | [Category routes](../backend/routes/category_routes.js) |
| Receipts | [Form](../frontend/scripts/receipts/receipt_form.js), [items](../frontend/scripts/receipts/receipt_items.js), [history](../frontend/scripts/receipts/receipt_history.js), [filters](../frontend/scripts/receipts/receipt_filters.js) | [Receipt routes](../backend/routes/receipt_routes.js) |
| Photos and PDFs | [Attachments](../frontend/scripts/receipts/receipt_attachments.js), [scanner](../frontend/scripts/receipts/receipt_scanner.js) | [Attachment routes](../backend/routes/attachment_routes.js), [scan routes](../backend/routes/scanner_routes.js) |
| Export CSV | [Download](../frontend/scripts/shared/csv_download.js) | [Report routes](../backend/routes/report_routes.js), [CSV generation](../backend/reports/csv_export.js) |

## Follow a receipt

1. The form collects the merchant, date, amount, category, and optional items. The [API client](../frontend/scripts/shared/api_client.js) sends a new receipt to `POST /api/receipts`.
2. The receipt handler checks the session and input. It saves the receipt, its items, and any attached file in one PostgreSQL transaction. Monetary amounts are stored as integer cents.
3. The browser reloads the receipt history and monthly summary. Filters apply to the history. The overview uses the selected month.
4. For a scan, the [recognizer](../backend/ocr/receipt_recognizer.js) starts a [worker](../backend/ocr/ocr_worker.js). The [PDF reader](../backend/ocr/pdf_reader.js) extracts embedded text or renders scanned pages. [Image processing](../backend/ocr/image_enhancement.js) helps with low contrast. The parsers suggest [receipt fields](../backend/ocr/receipt_field_parser.js) and [items](../backend/ocr/receipt_item_parser.js) for review before saving.

## Layout and shared tools

- [main.css](../frontend/styles/main.css) loads the styles in order. Use [themes.css](../frontend/styles/themes.css) for colours and fonts, [base.css](../frontend/styles/base.css) for common controls, and [responsive.css](../frontend/styles/responsive.css) for small screens.
- Feature styles cover [authentication](../frontend/styles/authentication.css), [overview](../frontend/styles/overview.css), [budget](../frontend/styles/budget.css), [receipts and categories](../frontend/styles/receipts.css), and [settings](../frontend/styles/settings.css).
- [Navigation](../frontend/scripts/shared/navigation.js) switches screens. [Formatters](../frontend/scripts/shared/formatters.js) handle dates, percentages, and CAD. [UI helpers](../frontend/scripts/shared/ui_helpers.js) provide shared React components for dialogs, status messages, icons and category options.
- [Assets](../frontend/assets/) contains the SnapSpend icon, the Inter font and its licence. Project settings hide installed dependencies in the VS Code Explorer.

## Storage and tests

- [database.js](../db/database.js) loads the local environment, opens the PostgreSQL pool and runs transactions on a single connection. [database_schema.js](../db/database_schema.js) creates the tables and indexes. [default_categories.js](../db/default_categories.js) provides each new user's initial categories.
- [local_postgres.js](../db/local_postgres.js) starts an optional portable Windows cluster when configured. The app connects through `DATABASE_URL`.
- [import_sqlite.js](../db/import_sqlite.js) copies an existing SQLite snapshot into an empty PostgreSQL database and verifies the results. The running app uses PostgreSQL exclusively. Git ignores `data/`, which holds local backups, logs and temporary files.
- [test_database.js](../tests/helpers/test_database.js) creates an isolated schema in `TEST_DATABASE_URL` and removes it after the test. [postgres.test.js](../tests/database/postgres.test.js) checks transactions, category uniqueness and the SQLite import.

Tests cover [HTTP routing and errors](../tests/server/http_server.test.js), [verification](../tests/authentication/bot_verification.test.js), the [receipt workflow](../tests/receipts/receipt_workflow.test.js), [field parsing](../tests/receipts/receipt_fields.test.js), [image recognition](../tests/receipts/receipt_ocr.test.js), [PDFs](../tests/receipts/receipt_pdf.test.js), and [CSV](../tests/reports/csv_export.test.js). [Fixtures](../tests/fixtures/) contains sample receipts. To run one file, use `node --test tests/receipts/receipt_pdf.test.js`.
