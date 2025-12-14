# IAAM Basketball Scraping System

## Overview

This system automatically scrapes game schedules and scores from:
1. **IAAM Central Website** - The official IAAM JV Basketball schedule
2. **Individual School Websites** - Each of the 8 schools' athletics pages

## Architecture

### Edge Functions

#### 1. `scrape-iaam-schedule`
- Scrapes the central IAAM schedule page
- Runs 3x daily (6 AM, 12 PM, 10 PM EST)
- Parses markdown format from Firecrawl
- Updates games table with scores and schedules
- **Supports tie detection** (is_tie column)

#### 2. `scrape-individual-school`
- Scrapes a single school's schedule
- Called by orchestration function
- Custom parsers for different school website platforms:
  - **Finalsite**: Spalding, St. Timothy's, St. Mary's
  - **McDonogh**: Custom athletics platform
  - **RankOne**: St. Frances (likely)
  - **RPCS**: Roland Park custom platform
- Detects conflicts between sources

#### 3. `scrape-all-schools`
- Orchestrates scraping of all 8 schools
- Runs once daily (8 PM EST)
- Waits 2 seconds between schools to avoid rate limiting
- Aggregates results and detects conflicts

#### 4. `trigger-manual-scrape`
- Manual trigger endpoint for admin panel
- Supports three modes:
  - `iaam` - Run only IAAM scraper
  - `school` - Run single school scraper (requires teamCode)
  - `all` - Run all scrapers (IAAM + all schools)

### Database Schema

#### New Columns Added

**games table:**
- `is_tie` (BOOLEAN) - Indicates if the game ended in a tie
- Constraint: When `is_tie = TRUE`, `home_score` must equal `away_score`

**teams table:**
- `schedule_url` - Direct URL to team's JV Girls Basketball schedule

#### Team Schedule URLs

```javascript
{
  spalding: "https://www.archbishopspalding.org/Team-Detail?Team=166739&SeasonLabel=2025%20-%202026",
  sttimothys: "https://www.stt.org/team-detail?fromId=261562&Team=150931&SeasonLabel=2025%20-%202026&siteId=1434",
  stmarys: "https://www.stmarysannapolis.org/Team-Detail?fromId=190022&Team=150439&SeasonLabel=2025%20-%202026&siteId=874",
  rolandpark: "https://www.rpcs.org/experience/athletics/team-pages/team-details-clone/~athletics-team-id/141",
  mcdonogh: "https://www.mcdonogh.org/athletics/teams-schedules/sport/girls-basketball/girls-junior-varsity-basketball/2942",
  stfrances: "https://app.rankone.com/Schedules/View_Schedule_Web.aspx?P=0&D=399452E6-5049-479E-8589-90DBBD03E2BD&S=4955&Sp=26&Tm=89719&L=2",
  // TODO: Add URLs for pallotti and mtdesales
}
```

### Automated Scheduling

**IAAM Scraper:**
- 6:00 AM EST (11:00 UTC)
- 12:00 PM EST (17:00 UTC)
- 10:00 PM EST (03:00 UTC next day)

**School Scrapers:**
- 8:00 PM EST (01:00 UTC next day)

## Deployment Instructions

### 1. Environment Variables

Set these in your Supabase project settings:

```bash
FIRECRAWL_API_KEY=your_firecrawl_api_key_here
SUPABASE_URL=your_project_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

### 2. Run Database Migrations

```bash
# In your Supabase project
cd supabase/migrations

# Apply migrations in order:
# 1. Add tie support
# 2. Update team schedule URLs
# 3. Add cron scheduling
```

### 3. Deploy Edge Functions

```bash
# Deploy all functions
supabase functions deploy scrape-iaam-schedule
supabase functions deploy scrape-individual-school
supabase functions deploy scrape-all-schools
supabase functions deploy trigger-manual-scrape
```

### 4. Configure Cron (Alternative Method)

If the migration approach doesn't work, manually configure cron:

```sql
-- In Supabase SQL Editor

-- Enable pg_cron
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Add cron jobs (see migration file for details)
```

### 5. Test Manual Trigger

```bash
# Test IAAM scraper
curl -X POST 'https://your-project.supabase.co/functions/v1/trigger-manual-scrape' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"scrapeType": "iaam"}'

# Test individual school scraper
curl -X POST 'https://your-project.supabase.co/functions/v1/trigger-manual-scrape' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"scrapeType": "school", "teamCode": "spalding"}'

# Test all scrapers
curl -X POST 'https://your-project.supabase.co/functions/v1/trigger-manual-scrape' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"scrapeType": "all"}'
```

## Features

### ✅ Implemented

1. **IAAM Central Scraping**
   - Markdown parsing from Firecrawl
   - Team name matching with aliases
   - Score extraction
   - Tie detection

2. **Individual School Scraping**
   - 6 of 8 schools have URLs configured
   - Custom parsers for different platforms
   - Conflict detection between sources

3. **Orchestration**
   - Runs all scrapers sequentially
   - Rate limiting (2s between requests)
   - Aggregated reporting

4. **Manual Triggers**
   - Admin panel can trigger scrapes
   - Selective scraping (IAAM, single school, or all)

5. **Tie Support**
   - Database column for ties
   - Automatic tie detection
   - Constraint validation

6. **Automated Scheduling**
   - Cron jobs for 3x daily IAAM scraping
   - Once daily school scraping

### ⚠️ TODO

1. **Missing School URLs**
   - Need exact JV Girls Basketball schedule URLs for:
     - St. Vincent Pallotti
     - Mount de Sales

2. **Parser Refinement**
   - Test parsers against actual school websites
   - Adjust selectors based on real HTML structure
   - Add fallback parsing strategies

3. **Conflict Resolution UI**
   - Dashboard to show conflicting scores
   - Manual resolution interface

4. **Enhanced Error Handling**
   - Retry logic for failed scrapes
   - Email notifications on errors
   - Fallback to cached data

5. **Testing**
   - Unit tests for parsers
   - Integration tests for edge functions
   - End-to-end scraping tests

## Monitoring

### Check Scrape Status

```sql
-- View last scrape
SELECT * FROM scrape_status ORDER BY last_scrape_at DESC LIMIT 2;

-- View recent activity
SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 20;

-- View scheduled cron jobs
SELECT * FROM cron.job;

-- View cron job run history
SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 20;
```

### Troubleshooting

**Scraper not running:**
1. Check cron jobs are scheduled: `SELECT * FROM cron.job;`
2. Check for errors in activity_log
3. Verify edge functions are deployed
4. Check Firecrawl API key is valid

**No games found:**
1. Check team URL is correct
2. Verify parser is matching the school's website format
3. Test Firecrawl output manually
4. Check team name aliases in teamMappings

**Conflicts detected:**
1. View activity_log for details
2. Check which schools report different scores
3. Manually verify correct score
4. Use manual override if needed

## Cost Considerations

**Firecrawl API:**
- IAAM scraper: 3 requests/day
- School scrapers: 6-8 requests/day (depending on configured schools)
- **Total: ~11 requests/day = ~330 requests/month**

**Supabase:**
- Edge function invocations: ~14/day = ~420/month
- Database queries: Minimal impact
- Storage: Minimal impact

## Future Enhancements

1. **Smart Scraping**
   - Only scrape if season is active
   - Skip scraping during off-season
   - Reduce frequency for future games

2. **Multi-Source Verification**
   - Compare IAAM vs school data
   - Flag discrepancies automatically
   - Trust score per source

3. **Real-time Updates**
   - Webhooks from schools (if available)
   - More frequent scraping on game days
   - Push notifications for new scores

4. **Analytics**
   - Scraping success rates
   - Data source reliability
   - Performance metrics

## Support

For issues or questions:
1. Check activity_log table for errors
2. Review Supabase function logs
3. Test manual triggers
4. Verify environment variables
