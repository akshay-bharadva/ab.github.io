# Reminders: one-time setup

Reminders are sent as Web Push notifications by a small Supabase Edge Function,
called every minute by `pg_cron`. All of it fits in Supabase's free tier
(about 43,000 function calls a month; the free limit is 500,000).

Until this is set up, the Reminders page says so and nothing else changes.

## 1. Run the migration

Run `supabase/migrations/20261211000900_os_reminders.sql` (schema v12), like the
earlier ones.

## 2. Make the keys

```sh
node scripts/vapid-keys.mjs
```

It prints three values. `VAPID_PRIVATE_KEY` and `CRON_SECRET` are secrets: don't
commit them or put them in any `NEXT_PUBLIC_` variable.

## 3. Deploy the function

With the [Supabase CLI](https://supabase.com/docs/guides/cli), logged in and
linked to your project (`supabase link --project-ref <ref>`):

```sh
supabase secrets set \
  VAPID_PUBLIC_KEY=... \
  VAPID_PRIVATE_KEY=... \
  VAPID_SUBJECT=mailto:you@example.com \
  CRON_SECRET=...
supabase functions deploy send-reminders --no-verify-jwt
```

- `VAPID_SUBJECT` is a contact address push services can use if something goes
  wrong; any `mailto:` or `https:` URL of yours.
- `--no-verify-jwt`: the cron call proves itself with `CRON_SECRET` instead.
- The function reaches the database with the project's built-in
  `SUPABASE_SERVICE_ROLE_KEY`. To use a new-style secret key instead, also set
  `SERVICE_KEY=sb_secret_...`. Either way the key can only call the four
  sending functions the migration grants; it can't read your tables.

## 4. Schedule it

Open `supabase/setup/reminders-cron.sql`, replace `<PROJECT_REF>` and
`<CRON_SECRET>`, and run it in the SQL editor. It enables `pg_cron` and `pg_net`,
stores the secret in Vault, and schedules the call every minute. The file also
has the queries to check that it runs and to stop it.

## 5. Build with the public key

Add a repository variable `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (Settings → Secrets and
variables → Actions → Variables) with the public key, then redeploy. It's public
by design: browsers need it to subscribe.

## 6. Turn it on per device

Open Settings → Reminders on each device and tap **Turn on notifications here**.

- **iPhone / iPad:** first add the admin to the Home Screen (Safari → Share →
  Add to Home Screen) and open it from there; Safari only allows notifications
  for installed apps.
- **Send a test from the server** queues a one-off reminder for now. It should
  arrive within a minute. If it doesn't, check the queries at the end of
  `reminders-cron.sql`, and the function's logs in the Supabase dashboard.

## How it behaves

- Times are wall-clock times in the reminder's time zone (the device's when you
  created it), so 08:00 stays 08:00 across daylight-saving changes.
- A reminder that's more than an hour late (for example, the project was paused)
  is skipped, not sent late.
- Devices that the push service says no longer exist are removed automatically.
- Notifications only ever open admin pages.
