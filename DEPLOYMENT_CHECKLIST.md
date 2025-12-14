# Deployment Checklist

Use this checklist to ensure proper deployment of the IAAM Basketball scraping system.

## Pre-Deployment

### 1. Account Setup
- [ ] Supabase account created
- [ ] Firecrawl account created ([firecrawl.dev](https://firecrawl.dev))
- [ ] Firecrawl API key obtained

### 2. Missing Data
- [ ] Obtain schedule URL for **St. Vincent Pallotti**
- [ ] Obtain schedule URL for **Mount de Sales**

## Database Setup

### 3. Extensions
```sql
-- Run in Supabase SQL Editor
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
```

- [ ] `pg_cron` extension enabled
- [ ] `pg_net` extension enabled

### 4. Migrations

Run these in order:

```bash
# Using Supabase CLI
supabase db push
```

Or manually in SQL Editor:

- [ ] Migration 1: `20250114000000_add_tie_support.sql`
- [ ] Migration 2: `20250114000001_update_team_schedule_urls.sql`
- [ ] Migration 3: `20250114000002_add_cron_scheduling.sql`

### 5. Verify Database Changes

```sql
-- Check is_tie column exists
SELECT is_tie FROM games LIMIT 1;

-- Check team URLs are updated
SELECT code, schedule_url FROM teams;

-- Check cron jobs are scheduled
SELECT * FROM cron.job;
```

- [ ] `is_tie` column exists in `games` table
- [ ] 6 teams have `schedule_url` populated
- [ ] 4 cron jobs exist

## Edge Functions Deployment

### 6. Set Environment Variables

In Supabase Dashboard → Project Settings → Edge Functions:

- [ ] `FIRECRAWL_API_KEY` = your_api_key

### 7. Deploy Functions

```bash
# Using Supabase CLI
supabase functions deploy scrape-iaam-schedule
supabase functions deploy scrape-individual-school
supabase functions deploy scrape-all-schools
supabase functions deploy trigger-manual-scrape
```

- [ ] `scrape-iaam-schedule` deployed
- [ ] `scrape-individual-school` deployed
- [ ] `scrape-all-schools` deployed
- [ ] `trigger-manual-scrape` deployed

### 8. Verify Functions

```bash
# Test IAAM scraper
curl -X POST 'https://YOUR_PROJECT.supabase.co/functions/v1/scrape-iaam-schedule' \
  -H 'Authorization: Bearer YOUR_SERVICE_ROLE_KEY'
```

- [ ] IAAM scraper returns success
- [ ] Check activity_log for scrape entry
- [ ] Check games table for new/updated games

## Cron Configuration

### 9. Configure Cron Settings

If using Supabase managed platform, set these in SQL Editor:

```sql
-- Set Supabase URL for cron jobs
ALTER DATABASE postgres SET app.settings.supabase_url = 'https://YOUR_PROJECT.supabase.co';

-- Set service role key for cron jobs
ALTER DATABASE postgres SET app.settings.service_role_key = 'YOUR_SERVICE_ROLE_KEY';
```

- [ ] `app.settings.supabase_url` configured
- [ ] `app.settings.service_role_key` configured

### 10. Verify Cron Jobs

```sql
-- List all cron jobs
SELECT jobid, jobname, schedule, command FROM cron.job;

-- Check job run history
SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
```

- [ ] 4 cron jobs listed
- [ ] Jobs have correct schedule
- [ ] Job runs appear in history (after first execution)

## Frontend Integration

### 11. Update Frontend Components

- [ ] `ScrapeStatusCard.tsx` - Add manual trigger buttons
- [ ] `StandingsTable.tsx` - Add ties column
- [ ] `ActivityLogPanel.tsx` - Display scraping activity
- [ ] Types updated to include `is_tie` field

### 12. Test Frontend Integration

In browser console:

```javascript
// Test manual scrape
const { data, error } = await supabase.functions.invoke('trigger-manual-scrape', {
  body: { scrapeType: 'iaam' }
});
console.log(data, error);
```

- [ ] Manual trigger button works
- [ ] Activity log displays
- [ ] Ties show in standings
- [ ] Scrape status updates

## Testing

### 13. Manual Trigger Tests

Test each scrape type:

- [ ] IAAM scraper (`{"scrapeType": "iaam"}`)
- [ ] Individual school (`{"scrapeType": "school", "teamCode": "spalding"}`)
- [ ] All scrapers (`{"scrapeType": "all"}`)

### 14. Verify Data

After running scrapers:

```sql
-- Check for new games
SELECT * FROM games ORDER BY scraped_at DESC LIMIT 10;

-- Check scrape status
SELECT * FROM scrape_status;

-- Check activity log
SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 10;
```

- [ ] Games added/updated
- [ ] Scrape status updated
- [ ] Activity logged
- [ ] No errors in logs

### 15. Test Tie Functionality

```sql
-- Create a test tie
INSERT INTO games (home_team_id, away_team_id, game_date, status, home_score, away_score, is_tie, source)
VALUES (
  (SELECT id FROM teams WHERE code = 'spalding'),
  (SELECT id FROM teams WHERE code = 'rolandpark'),
  NOW(),
  'completed',
  35,
  35,
  true,
  'test'
);

-- Verify it shows in standings
SELECT * FROM games WHERE is_tie = true;
```

- [ ] Tie game created successfully
- [ ] Tie shows in standings with "T" column
- [ ] Win percentage calculated correctly with ties

## Monitoring Setup

### 16. Create Monitoring Queries

Save these as views or queries:

```sql
-- Scraping health check
CREATE VIEW scraping_health AS
SELECT
  id,
  last_scrape_at,
  next_scrape_at,
  games_added_today,
  conflicts_detected,
  last_error,
  CASE
    WHEN last_scrape_at > NOW() - INTERVAL '4 hours' THEN 'Healthy'
    WHEN last_scrape_at > NOW() - INTERVAL '24 hours' THEN 'Warning'
    ELSE 'Error'
  END as status
FROM scrape_status;

-- Recent activity
CREATE VIEW recent_scraping_activity AS
SELECT * FROM activity_log
WHERE action LIKE '%scrape%'
ORDER BY created_at DESC
LIMIT 50;
```

- [ ] Monitoring views created
- [ ] Can check scraping health easily

### 17. Set Up Alerts (Optional)

If using Supabase alerts or external monitoring:

- [ ] Alert on scrape failures
- [ ] Alert on conflicts detected
- [ ] Alert on stale data (no scrape in 24h)

## Production Checklist

### 18. Final Verification

- [ ] All 4 edge functions deployed and tested
- [ ] All 3 migrations applied successfully
- [ ] Cron jobs scheduled and running
- [ ] At least 6 team URLs configured
- [ ] Manual trigger works from admin panel
- [ ] Activity log displaying correctly
- [ ] Standings showing ties
- [ ] No errors in Supabase logs

### 19. Documentation

- [ ] README.md reviewed
- [ ] SCRAPING_SETUP.md accessible
- [ ] FRONTEND_INTEGRATION.md reviewed
- [ ] Team knows how to use manual triggers
- [ ] Team knows how to check activity log

### 20. Future Tasks

Note these for later:

- [ ] Add missing URLs for Pallotti and Mt. De Sales
- [ ] Test parsers against actual school websites
- [ ] Refine scraping schedules if needed
- [ ] Add conflict resolution UI
- [ ] Consider email notifications for errors

## Rollback Plan

If something goes wrong:

### Disable Cron Jobs
```sql
SELECT cron.unschedule('scrape-iaam-schedule-morning');
SELECT cron.unschedule('scrape-iaam-schedule-noon');
SELECT cron.unschedule('scrape-iaam-schedule-night');
SELECT cron.unschedule('scrape-all-schools-daily');
```

### Revert Migrations
```sql
-- Remove is_tie column
ALTER TABLE games DROP COLUMN IF EXISTS is_tie;

-- Clear schedule URLs
UPDATE teams SET schedule_url = NULL;
```

### Undeploy Functions
```bash
# Delete functions from Supabase Dashboard
# Or disable them by removing environment variables
```

## Support Contacts

- **Supabase Support**: [support.supabase.com](https://support.supabase.com)
- **Firecrawl Support**: [firecrawl.dev/support](https://firecrawl.dev/support)
- **Project Lead**: [Add contact info]

---

## Deployment Date

- [ ] Deployed on: ________________
- [ ] Deployed by: ________________
- [ ] All checks passed: ☐

## Post-Deployment Monitoring

Week 1:
- [ ] Day 1: Verify cron runs
- [ ] Day 3: Check for conflicts
- [ ] Day 7: Review scraping success rate

Week 2:
- [ ] Review activity logs
- [ ] Optimize scraping schedules if needed
- [ ] Add missing school URLs

Month 1:
- [ ] Cost analysis (Firecrawl usage)
- [ ] Performance review
- [ ] User feedback collection
