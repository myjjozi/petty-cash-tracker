/* Shared-database settings. Leave empty to run in single-device mode (no server).
   Values come from Supabase > Project Settings > API Keys. Both are safe to publish:
   the publishable key only works together with the row level security rules in supabase/schema.sql.
   NEVER put the secret / service_role key in this file. */
/* goLive: until this date the admin can delete anything, including posted entries, and clear all test data (Setup). */
window.PCT_CONFIG = { goLive: "2027-01-01", url: "https://cbpklnmatbbocganyidr.supabase.co", key: "sb_publishable_cTHougLa-_n0LUhPPDTmWA_R38Gof3H" };
