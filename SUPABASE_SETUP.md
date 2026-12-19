# Shared database setup (about 10 minutes, free)

You do this once. Employees never see any of it: they open the app link and sign in with an employee code and PIN.

## 1. Create the project
1. Sign in at <https://supabase.com/dashboard> and click **New project**.
2. Name it (for example `petty-cash`), choose the region closest to your staff, and set a **database password** (store it in your password manager; the app never needs it).
3. Wait about two minutes until the project is ready.

## 2. Turn off email confirmation
**Authentication → Sign In / Providers → Email → switch OFF "Confirm email" → Save.**
(Employees log in with a code, not a real email address, so there is nothing to confirm.)

## 3. Create the tables and rules
1. Open **SQL Editor → New query**.
2. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql). On the line marked `EDIT ME`, put your own name.
3. Click **Run**. You should see "Success. No rows returned". It is safe to run again later.

## 4. Connect the app
1. **Project Settings → API**. Copy the **Project URL** and the **publishable** key (older projects: the **anon public** key).
2. Edit `js/config.js` in your copy of the repository:
   ```js
   window.PCT_CONFIG = { url: "https://xxxx.supabase.co", key: "eyJ..." };
   ```
   Both values are meant to be public. The rules in step 3 are what protect the data.
   (No repository? On the first screen choose **Connect a shared database** and paste them there.)
3. Never put the `service_role` key anywhere in the app.

## 5. Activate yourself, then add people
1. Open the app. Tap **Activate my code**, enter code **ADMIN** and choose your PIN (6 to 12 digits).
2. **Setup**: set the company name and prefix.
3. **Team → Add employee**: name, code, starting PIN. Tick **Can approve** for approvers. Send the code and PIN by WhatsApp from the card that appears.
4. **Deposits**: record the petty cash transferred to each employee.

Employees open the same link, sign in, and can change their PIN under **My expenses**.

## Troubleshooting
- *"This code cannot be activated"*: the code is not in Team yet, or it was already activated.
- *"Setup problem … Confirm email"*: step 2 was skipped. Turn it off, then use **Reset PIN** on that person.
- *"Wrong employee code or PIN"* after a reset: tell the person the new PIN exactly as shown.
