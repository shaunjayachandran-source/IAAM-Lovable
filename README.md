# IAAM JV Girls Basketball League Tracker

A comprehensive web application for tracking IAAM JV Girls Basketball league standings, schedules, and scores with automated scraping from multiple sources.

## Features

### 🏀 Core Functionality
- **Real-time Standings** - Live league standings with W-L-T records and win percentages
- **Game Schedule** - Upcoming games and recent results
- **Score Tracking** - Automated score updates from official sources
- **Tie Support** - Proper handling of tied games (e.g., RPCS vs Spalding)
- **Admin Dashboard** - Manual game entry and scraping controls

### 🤖 Automated Scraping System

#### Multi-Source Data Collection
1. **IAAM Central Website** - Official league schedule (3x daily)
2. **Individual School Websites** - Each school's athletics page (1x daily)

#### Smart Features
- ✅ Conflict detection between sources
- ✅ Manual override protection (won't overwrite manual entries)
- ✅ Deduplication (prevents duplicate games)
- ✅ Tie detection and tracking
- ✅ Activity logging for all scraping operations

## Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS (Lovable)
- **Backend**: Supabase (PostgreSQL + Edge Functions)
- **Scraping**: Firecrawl API
- **Scheduling**: pg_cron (PostgreSQL extension)

## Project Structure

```
├── supabase/
│   ├── functions/
│   │   ├── scrape-iaam-schedule/      # IAAM scraper (3x daily)
│   │   ├── scrape-individual-school/  # Individual school scraper
│   │   ├── scrape-all-schools/        # Orchestration for all schools
│   │   └── trigger-manual-scrape/     # Manual trigger API
│   ├── migrations/
│   │   ├── 20250114000000_add_tie_support.sql
│   │   ├── 20250114000001_update_team_schedule_urls.sql
│   │   └── 20250114000002_add_cron_scheduling.sql
│   └── config.toml
├── src/
│   ├── components/
│   │   ├── StandingsTable.tsx
│   │   ├── RecentResults.tsx
│   │   ├── UpcomingGames.tsx
│   │   ├── ScrapeStatusCard.tsx
│   │   ├── ActivityLogPanel.tsx
│   │   └── ManualEntryForm.tsx
│   └── integrations/supabase/
├── SCRAPING_SETUP.md           # Detailed scraping documentation
├── FRONTEND_INTEGRATION.md     # Frontend integration guide
└── README.md                   # This file
```

## Quick Start

### Prerequisites
- Supabase account
- Firecrawl API key ([get one here](https://firecrawl.dev))
- Node.js 18+ (for local development)

### 1. Database Setup

```bash
# Run migrations in Supabase SQL Editor
# Or using Supabase CLI:
supabase db push
```

### 2. Environment Variables

In Supabase Dashboard → Project Settings → Edge Functions:

```bash
FIRECRAWL_API_KEY=your_api_key_here
```

### 3. Deploy Edge Functions

```bash
supabase functions deploy scrape-iaam-schedule
supabase functions deploy scrape-individual-school
supabase functions deploy scrape-all-schools
supabase functions deploy trigger-manual-scrape
```

### 4. Enable Extensions

In Supabase SQL Editor:

```sql
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
```

### 5. Verify Cron Jobs

```sql
SELECT * FROM cron.job;
```

You should see:
- `scrape-iaam-schedule-morning` (6 AM EST)
- `scrape-iaam-schedule-noon` (12 PM EST)
- `scrape-iaam-schedule-night` (10 PM EST)
- `scrape-all-schools-daily` (8 PM EST)

## Usage

### Manual Scraping

From the Admin Dashboard:
- **Scrape IAAM** - Updates from official IAAM schedule
- **Scrape All** - Runs IAAM + all school scrapers

Or via API:

```bash
curl -X POST 'https://your-project.supabase.co/functions/v1/trigger-manual-scrape' \
  -H 'Authorization: Bearer YOUR_ANON_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"scrapeType": "all"}'
```

### Manual Game Entry

Use the Admin Dashboard to manually enter game results:
1. Select teams and date
2. Enter scores
3. Submit

Manual entries are protected from being overwritten by automated scraping.

## Team Schedule URLs

The system scrapes from these specific URLs:

| Team | Schedule URL | Status |
|------|-------------|--------|
| Archbishop Spalding | [Link](https://www.archbishopspalding.org/Team-Detail?Team=166739&SeasonLabel=2025%20-%202026) | ✅ |
| St. Timothy's | [Link](https://www.stt.org/team-detail?fromId=261562&Team=150931&SeasonLabel=2025%20-%202026&siteId=1434) | ✅ |
| St. Mary's | [Link](https://www.stmarysannapolis.org/Team-Detail?fromId=190022&Team=150439&SeasonLabel=2025%20-%202026&siteId=874) | ✅ |
| Roland Park | [Link](https://www.rpcs.org/experience/athletics/team-pages/team-details-clone/~athletics-team-id/141) | ✅ |
| McDonogh | [Link](https://www.mcdonogh.org/athletics/teams-schedules/sport/girls-basketball/girls-junior-varsity-basketball/2942) | ✅ |
| St. Frances | [Link](https://app.rankone.com/Schedules/View_Schedule_Web.aspx?P=0&D=399452E6-5049-479E-8589-90DBBD03E2BD&S=4955&Sp=26&Tm=89719&L=2) | ✅ |
| St. Vincent Pallotti | TBD | ⚠️ Missing |
| Mount de Sales | TBD | ⚠️ Missing |

## Monitoring

### View Scrape Status

```sql
SELECT * FROM scrape_status ORDER BY last_scrape_at DESC;
```

### View Activity Log

```sql
SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 20;
```

### Check Cron History

```sql
SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 20;
```

## Database Schema

### Key Tables

- **teams** - 8 IAAM teams with schedule URLs
- **games** - All games (scheduled and completed)
  - `is_tie` - Indicates tied games
  - `manually_overridden` - Protects manual entries
  - `source` - Tracks data source
- **scrape_status** - Last scrape times and statistics
- **activity_log** - All system activity and errors

## Automated Schedule

| Scraper | Frequency | Times (EST) |
|---------|-----------|-------------|
| IAAM Schedule | 3x daily | 6 AM, 12 PM, 10 PM |
| Individual Schools | 1x daily | 8 PM |

## Cost Estimates

**Firecrawl:**
- ~11 scrapes/day = ~330/month
- Free tier: 500/month ✅
- Paid: $0.02/scrape = $6.60/month

**Supabase:**
- Edge Functions: ~420 invocations/month
- Free tier: 500K/month ✅
- Database: Minimal usage

**Total: $0-7/month** (depending on Firecrawl plan)

## Documentation

- **[SCRAPING_SETUP.md](./SCRAPING_SETUP.md)** - Detailed scraping system documentation
- **[FRONTEND_INTEGRATION.md](./FRONTEND_INTEGRATION.md)** - Frontend integration guide

## Contributing

### Adding a New School URL

1. Update migration:
```sql
UPDATE teams SET schedule_url = 'NEW_URL' WHERE code = 'teamcode';
```

2. Test the scraper:
```bash
curl -X POST 'https://your-project.supabase.co/functions/v1/trigger-manual-scrape' \
  -H 'Authorization: Bearer YOUR_KEY' \
  -d '{"scrapeType": "school", "teamCode": "teamcode"}'
```

3. Check activity log for results

### Adding a New Parser

Edit `supabase/functions/scrape-individual-school/index.ts`:

```typescript
function parseNewSchoolSchedule(html: string, teamCode: string): ParsedGame[] {
  // Custom parsing logic for new school
}
```

## Troubleshooting

**Scraper returns 0 games:**
1. Check team URL is correct
2. Verify Firecrawl can access the page
3. Test parser against actual HTML
4. Check activity_log for errors

**Scores not updating:**
1. Verify cron jobs are running
2. Check scrape_status table
3. Look for errors in activity_log
4. Test manual trigger

**Conflicts detected:**
1. View details in activity_log
2. Verify correct score manually
3. Use manual override if needed

See [SCRAPING_SETUP.md](./SCRAPING_SETUP.md) for detailed troubleshooting.

## License

MIT

## Support

For issues or questions, create an issue in the GitHub repository.

---

**Built with ❤️ for the IAAM JV Girls Basketball League**
