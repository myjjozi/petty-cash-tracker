# Petty Cash Tracker

Open-source petty cash for small companies. Employees photograph receipts, the office approves them, balances stay honest, and month-end exports go to your accounting system.

**Two ways to run it, both free:**

1. **Single device** – no server, no sign-up. Everything runs in the browser and data stays on that device.
2. **Shared database (teams)** – a free [Supabase](https://supabase.com) project. Employees sign in on their own phones with an **employee code + PIN**, claims reach approvers live, and the admin picks who can approve. Setup guide: [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

It is a static web app (GitHub Pages) either way. Anyone with the link can fork it and improve it.

Built for Saudi businesses (ZATCA e-invoice QR, 15% VAT, Arabic receipts) but works anywhere: change currency, VAT rate and categories in Setup.

## What it does

**Employees (phone)**
- Scan a receipt. A ZATCA e-invoice QR fills supplier, VAT number, date, total and VAT. Otherwise on-device OCR (English + Arabic) fills what it can. Yellow fields were auto-filled: check them.
- Save expenses, then send one file to the office by WhatsApp or email.
- See their own statement: deposits, claims, balance.

**Office (computer)**
- Receive claims files, approve / return / reject with comments. Serial numbers (`PC-0001`) are assigned on receipt.
- Record deposits (with transfer slip), edit and delete with a logged reason.
- Dashboard, employee ledger, records and receipts (ZIP + Excel index), activity log.
- Controls: duplicate invoice, duplicate payment, VAT-number and 15% VAT check, missing receipt, future date, closed period, over-balance, self-approval.
- Month-end checklist, CSV / Excel export of approved expenses for your accounting system, mark as posted, close the month.
- Backup and restore, optional PIN.

## Shared database mode

| Role | Can do |
|---|---|
| **Employee** | Scan and submit expenses, withdraw a pending one, see own balance and statement, change own PIN |
| **Approver** (ticked by the admin in **Team**) | Everything an employee can, plus approve / return / reject anyone's claims, see Records |
| **Admin** | Everything: deposits, month-end, setup, add employees, reset PINs, switch people off, delete records |

These limits are enforced by the database (row level security in `supabase/schema.sql`), not just hidden in the screens. Receipt photos sit in a private storage bucket. Sign-in uses Supabase Auth: the employee code becomes a login name and the PIN the password (6 to 12 digits).

## Single-device mode: how people share data without a server

Claims and balances travel as small `.json` files (they include the receipt photos):

```
Employee phone ──claims file──▶ Office
Employee phone ◀──update file── Office   (decisions, serial numbers, balance, settings)
```

1. Office: **Team → Add employee → Send invite**. The employee opens the file on their phone and is ready, with your categories and balance.
2. Employee: scan, **Save expense**, then **Send to approver**.
3. Office: **Approvals → Open claims file** → approve.
4. Office: **Send update** → the employee imports it under **My expenses → Open update from office**.

## Use it

Open the published page, or run locally: `python3 -m http.server` and open `http://localhost:8000`. It can be installed to the phone home screen (PWA).

## Publish your own copy (GitHub Pages, free)

1. Create a **public** repository, for example `petty-cash-tracker`, and upload all files from this folder (keep the folder structure; `.nojekyll` must be included).
2. **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)` → Save.**
3. After a minute the app is live at `https://<your-username>.github.io/petty-cash-tracker/`.
4. Edit `REPO_URL` at the top of `js/ui.js` to point at your repo.

Anyone with the link can use it. Each person's data lives only in their own browser.

## Honest limits

**Shared database mode**
- A 6-digit PIN is only as strong as the sign-in rate limits Supabase applies. Ask staff not to use 123456, and switch people off when they leave.
- Closed-month and self-approval rules are enforced in the app, not in the database. An admin or approver can bypass them with direct database access.
- Needs internet. Your data lives in your own Supabase project: use its backups and the Excel / ZIP exports.

**Single-device mode**
- **Local-first, not audit-grade.** Roles are device modes, not accounts. The PIN stops casual access but does not encrypt. Anyone with the office device and its backup file has the ledger.
- **No live shared dashboard** in this mode: the office sees claims when it opens a file. Use shared database mode for live data.
- **One office device** holds the master ledger. To move it, use Setup → Backup / Restore. Back up weekly: clearing browser data deletes everything.
- **OCR / QR / PDF libraries load from a CDN** (jsDelivr) the first time and are then cached. Without internet the scanner still works for typing; auto-fill needs the libraries once.
- The interface is English. Arabic and RTL data work; an Arabic UI is a good first issue.
- Receipt reading is a helper, not a guarantee. Always check the yellow fields.

## Development

```
node tests/run.js
```

See [CONTRIBUTING.md](CONTRIBUTING.md). License: [MIT](LICENSE).

Third-party libraries (loaded from CDN on demand): [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0), [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), [pdf.js](https://github.com/mozilla/pdf.js) (Apache-2.0).
