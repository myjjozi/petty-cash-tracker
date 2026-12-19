# Contributing

Anyone with the link can fork this repo and send a pull request.

## Run it
No build step. From the repo root:

```
python3 -m http.server 8000      # then open http://localhost:8000
node tests/run.js                # unit tests (parsing, QR, balances, ZIP/CSV)
```

## Code map
| File | What lives there |
|---|---|
| `js/util.js` | helpers, ZATCA QR decoder, CSV / XLSX / ZIP builders, icons |
| `js/store.js` | IndexedDB layer, state `S`, balances, flags, file-exchange import/export |
| `js/scan.js` | receipt reading: QR (jsQR), OCR (Tesseract.js), PDF (pdf.js), field parsing |
| `js/ui.js` | shell, navigation, modals, onboarding, lock screen |
| `js/employee.js` | scan, my expenses, send claims |
| `js/office1.js` | dashboard, approvals, records and receipts |
| `js/office2.js` | deposits, ledger, month-end, activity, team, setup |

Scripts are plain classic `<script>` files sharing globals, so the app also works when opened from disk.

## Good first issues
- Arabic user interface (the data and inputs already support Arabic and RTL).
- Optional sync adapter (Supabase / Firebase / Google Sheets) so the office sees claims live.
- Export presets for more accounting systems (Zoho Books, QuickBooks, Odoo, Wafeq import).
- Bundle jsQR / Tesseract / pdf.js into `lib/` for fully offline use.
- Encrypt the local database with the PIN.

Please keep the app dependency-free and keep user data on the device unless the user opts in.
