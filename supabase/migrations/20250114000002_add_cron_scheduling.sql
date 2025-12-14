-- Enable pg_cron extension for scheduled jobs
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Grant necessary permissions
GRANT USAGE ON SCHEMA cron TO postgres;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA cron TO postgres;

-- Schedule IAAM scraper to run 3 times daily
-- Times: 6 AM, 12 PM, 10 PM EST (11 AM, 5 PM, 3 AM UTC)
SELECT cron.schedule(
  'scrape-iaam-schedule-morning',
  '0 11 * * *',  -- 11 AM UTC = 6 AM EST
  $$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url') || '/functions/v1/scrape-iaam-schedule',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key'),
      'Content-Type', 'application/json'
    )
  ) AS request_id;
  $$
);

SELECT cron.schedule(
  'scrape-iaam-schedule-noon',
  '0 17 * * *',  -- 5 PM UTC = 12 PM EST
  $$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url') || '/functions/v1/scrape-iaam-schedule',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key'),
      'Content-Type', 'application/json'
    )
  ) AS request_id;
  $$
);

SELECT cron.schedule(
  'scrape-iaam-schedule-night',
  '0 3 * * *',  -- 3 AM UTC = 10 PM EST
  $$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url') || '/functions/v1/scrape-iaam-schedule',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key'),
      'Content-Type', 'application/json'
    )
  ) AS request_id;
  $$
);

-- Schedule individual school scrapers to run once daily at 8 PM EST (1 AM UTC)
SELECT cron.schedule(
  'scrape-all-schools-daily',
  '0 1 * * *',  -- 1 AM UTC = 8 PM EST
  $$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url') || '/functions/v1/scrape-all-schools',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key'),
      'Content-Type', 'application/json'
    )
  ) AS request_id;
  $$
);

-- View scheduled jobs
COMMENT ON EXTENSION pg_cron IS 'Automated scraping schedule: IAAM scraper runs at 6 AM, 12 PM, and 10 PM EST. Individual school scrapers run at 8 PM EST.';

-- To view all scheduled jobs, run:
-- SELECT * FROM cron.job;

-- To unschedule a job (if needed):
-- SELECT cron.unschedule('scrape-iaam-schedule-morning');
