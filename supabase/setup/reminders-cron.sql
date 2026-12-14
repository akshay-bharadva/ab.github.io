-- Runs the send-reminders Edge Function every minute. Run this once in the
-- Supabase SQL editor, after deploying the function (docs/REMINDERS.md).
-- It's not a migration because it holds a secret and your project's URL.
--
-- Replace the two placeholders first:
--   <PROJECT_REF>  your project's ref (the xxxx in https://xxxx.supabase.co)
--   <CRON_SECRET>  the same random value you set with `supabase secrets set CRON_SECRET=…`

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Keep the secret in Vault, not in the job's text.
select vault.create_secret('<CRON_SECRET>', 'reminders_cron_secret');

select cron.schedule(
  'send-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- To check it's running:   select * from cron.job_run_details order by start_time desc limit 5;
-- To see what it answered: select status_code, content from net._http_response order by created desc limit 5;
-- To stop it:              select cron.unschedule('send-reminders');
