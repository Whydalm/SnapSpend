# SnapSpend HTTP API

Use the same origin as the website. The local default is `http://127.0.0.1:3000`. Endpoints below include the `/api` prefix. Send JSON with `Content-Type: application/json` unless an endpoint specifies a file. Responses are JSON except for file and CSV downloads.

## Authentication

| Method and path | Input | Result |
| --- | --- | --- |
| POST `/api/auth/register` | `name`, `email`, `password`, `passwordConfirmation`, `turnstileToken` when enabled | 201, user and session cookie |
| POST `/api/auth/login` | `email`, `password`, `turnstileToken` when enabled | User and session cookie |
| GET `/api/auth/me` | Session cookie | Current user |
| PUT `/api/auth/email` | `currentPassword`, `email` | Updated user |
| PUT `/api/auth/password` | `currentPassword`, `password`, `passwordConfirmation` | Updated user, other sessions revoked |
| POST `/api/auth/logout` | Session cookie | Revoked session and expired cookie |

Keep the `snapspend_session` cookie returned in `Set-Cookie` and send it with subsequent requests. The app stores a hash of the session token in PostgreSQL. Sessions last seven days. The cookie uses HttpOnly and SameSite Strict. HTTPS deployments also set Secure. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

New passwords require 8–16 characters, an uppercase letter, a special character and no whitespace. Registration and login use separate Turnstile actions, `register` and `login`. Obtain a fresh widget token for each submission. The app limits registration, login and credential updates to 20 combined attempts per client IP per 15 minutes per running server. A restart resets this in-memory limit.

## Receipts and files

All data endpoints require a signed-in user. IDs are scoped to the session owner. Dates use YYYY-MM-DD. Requests use decimal strings for receipt totals and item prices. Stored amounts and JSON response fields ending in `Cents` are integer CAD cents.

| Method and path | Purpose |
| --- | --- |
| GET `/api/receipts` | List receipts with optional `search`, `category`, `from`, `to` filters. Dates are inclusive. |
| POST `/api/receipts` | Create a receipt. Send JSON or multipart form fields `receipt` (JSON string) and `file` (binary). |
| GET, PUT, DELETE `/api/receipts/:id` | Read one receipt with items, update it or delete it and its attachment. |
| PUT, GET, DELETE `/api/receipts/:id/image` | Upload raw file bytes, download or remove an attachment. Use GET with `?preview=1` for the first page of a PDF. |
| POST `/api/receipts/scan` | Scan raw bytes without saving. |
| POST `/api/receipts/:id/scan` | Scan a saved attachment. |

Example JSON for a new receipt with one item and a total that includes tax

```json
{
  "merchant": "Example Market",
  "purchaseDate": "2025-03-08",
  "amount": "12.34",
  "categoryId": null,
  "items": [
    { "name": "Coffee", "quantity": 2, "unitPrice": "5.50" }
  ]
}
```

Use up to 50 items per receipt. Use the actual MIME type for raw uploads. Supported types are `image/jpeg`, `image/png` and `application/pdf`, up to 5 MiB and up to five PDF pages. Scan results include the text, confidence, suggested fields and items. Review suggestions before saving.

## Categories, budget and reports

| Method and path | Purpose |
| --- | --- |
| GET, POST `/api/categories` | List categories or create one with `name` and a six-digit hex `color` such as `#397a56`. |
| PUT, DELETE `/api/categories/:id` | Edit or remove a category. Existing receipts are kept. |
| PUT, DELETE `/api/budget` | Set the recurring monthly limit with `{"budgetCents":25000}` or remove it. |
| GET `/api/reports/summary?month=2025-03` | Read the budget, monthly totals, categories, comparison months and months with spending. |
| GET `/api/reports/export` | Download a CSV with the same filters as the receipt list. |

Appearance preferences are local browser settings. They are separate from account data. The unauthenticated `GET /healthz` endpoint returns 200 when PostgreSQL responds or 503 when unavailable.

## Errors

Errors normally have the form `{"error":"Please sign in."}`. Common statuses include 400 for invalid fields, 401 for missing sessions, 403 for failed verification or wrong origin, 404 for a missing record, 409 for conflicts, 413 for large requests, 415 for unsupported formats, 422 for unreadable files, 429 for throttling or a busy OCR worker, 503 for unavailable verification and 504 for an OCR timeout.
