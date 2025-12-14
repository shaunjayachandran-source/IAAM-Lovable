# Frontend Integration Guide

## Integrating Manual Scraping with ScrapeStatusCard

### 1. Update ScrapeStatusCard Component

Add buttons to trigger manual scraping:

```tsx
// src/components/ScrapeStatusCard.tsx

import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

export const ScrapeStatusCard = () => {
  const [loading, setLoading] = useState<string | null>(null);
  const { toast } = useToast();

  const handleManualScrape = async (scrapeType: 'iaam' | 'all' | 'school', teamCode?: string) => {
    setLoading(scrapeType);

    try {
      const { data, error } = await supabase.functions.invoke('trigger-manual-scrape', {
        body: { scrapeType, teamCode }
      });

      if (error) throw error;

      toast({
        title: 'Scrape Started',
        description: `${scrapeType.toUpperCase()} scraper is running...`,
      });

      // Optionally refetch scrape status here
      // await refetchScrapeStatus();

    } catch (error) {
      console.error('Manual scrape error:', error);
      toast({
        title: 'Scrape Failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Existing status display */}

      <div className="flex gap-2">
        <Button
          onClick={() => handleManualScrape('iaam')}
          disabled={loading === 'iaam'}
          variant="outline"
        >
          {loading === 'iaam' ? 'Running...' : 'Scrape IAAM'}
        </Button>

        <Button
          onClick={() => handleManualScrape('all')}
          disabled={loading === 'all'}
        >
          {loading === 'all' ? 'Running...' : 'Scrape All'}
        </Button>
      </div>
    </div>
  );
};
```

### 2. Display Tie Results

Update the standings calculation to handle ties:

```tsx
// src/components/StandingsTable.tsx

interface TeamStanding {
  team: string;
  wins: number;
  losses: number;
  ties: number;  // Add this
  winPercentage: number;
}

const calculateStandings = (games: Game[]): TeamStanding[] => {
  // ... existing code

  games.forEach((game) => {
    if (game.status !== 'completed') return;

    // Handle ties
    if (game.is_tie) {
      standings[game.home_team_id].ties++;
      standings[game.away_team_id].ties++;
      return;
    }

    // ... existing win/loss logic
  });

  // ... rest of function
};
```

### 3. Display Ties in UI

Update the standings table to show ties:

```tsx
// In StandingsTable.tsx

<TableHeader>
  <TableRow>
    <TableHead>Team</TableHead>
    <TableHead className="text-center">W</TableHead>
    <TableHead className="text-center">L</TableHead>
    <TableHead className="text-center">T</TableHead> {/* Add this */}
    <TableHead className="text-center">PCT</TableHead>
  </TableRow>
</TableHeader>

<TableBody>
  {sortedStandings.map((standing) => (
    <TableRow key={standing.team}>
      <TableCell>{standing.team}</TableCell>
      <TableCell className="text-center">{standing.wins}</TableCell>
      <TableCell className="text-center">{standing.losses}</TableCell>
      <TableCell className="text-center">{standing.ties}</TableCell> {/* Add this */}
      <TableCell className="text-center">{standing.winPercentage.toFixed(3)}</TableCell>
    </TableRow>
  ))}
</TableBody>
```

### 4. Show Tie Indicator in Game Results

```tsx
// In RecentResults.tsx or game display components

const GameResult = ({ game }: { game: Game }) => {
  const isTie = game.is_tie;

  return (
    <div className="game-result">
      <div className="teams">
        {game.home_team.short_name} vs {game.away_team.short_name}
      </div>
      <div className="score">
        {game.home_score} - {game.away_score}
        {isTie && <span className="ml-2 text-yellow-500">TIE</span>}
      </div>
    </div>
  );
};
```

### 5. Update Supabase Types

Make sure your Supabase types include the new columns:

```typescript
// src/integrations/supabase/types.ts

export interface Game {
  id: string;
  home_team_id: string;
  away_team_id: string;
  game_date: string;
  home_score: number | null;
  away_score: number | null;
  status: 'scheduled' | 'completed';
  manually_overridden: boolean | null;
  source: string;
  is_tie: boolean | null;  // Add this
  scraped_at: string | null;
  created_at: string;
  updated_at: string;
}
```

### 6. Activity Log Display

Show scraping activity in the admin panel:

```tsx
// src/components/ActivityLogPanel.tsx

import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export const ActivityLogPanel = () => {
  const { data: activities } = useQuery({
    queryKey: ['activity-log'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('activity_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      return data;
    },
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  return (
    <div className="space-y-2">
      {activities?.map((activity) => (
        <div key={activity.id} className="border-b pb-2">
          <div className="flex justify-between">
            <span className="font-semibold">{activity.action}</span>
            <span className="text-sm text-muted-foreground">
              {new Date(activity.created_at).toLocaleString()}
            </span>
          </div>
          <div className="text-sm">{activity.message}</div>
          {activity.details && (
            <pre className="text-xs mt-1 p-2 bg-muted rounded">
              {JSON.stringify(activity.details, null, 2)}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
};
```

### 7. Conflict Detection UI

Display conflicts when they're detected:

```tsx
// src/components/ConflictAlert.tsx

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertTriangle } from 'lucide-react';

export const ConflictAlert = ({ conflicts }: { conflicts: number }) => {
  if (conflicts === 0) return null;

  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>Data Conflicts Detected</AlertTitle>
      <AlertDescription>
        {conflicts} game(s) have conflicting scores between sources.
        Please review in the admin panel.
      </AlertDescription>
    </Alert>
  );
};
```

## Testing the Integration

### 1. Test Manual Triggers

In your browser console:

```javascript
// Test IAAM scraper
const { data, error } = await supabase.functions.invoke('trigger-manual-scrape', {
  body: { scrapeType: 'iaam' }
});
console.log(data, error);

// Test individual school
const { data, error } = await supabase.functions.invoke('trigger-manual-scrape', {
  body: { scrapeType: 'school', teamCode: 'spalding' }
});
console.log(data, error);

// Test all scrapers
const { data, error } = await supabase.functions.invoke('trigger-manual-scrape', {
  body: { scrapeType: 'all' }
});
console.log(data, error);
```

### 2. Monitor Scrape Status

```javascript
// Watch scrape status in real-time
const subscription = supabase
  .channel('scrape-status-changes')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'scrape_status'
  }, (payload) => {
    console.log('Scrape status updated:', payload);
  })
  .subscribe();
```

### 3. Check Activity Log

```javascript
// Fetch recent activity
const { data } = await supabase
  .from('activity_log')
  .select('*')
  .order('created_at', { ascending: false })
  .limit(10);

console.log(data);
```

## Environment Setup

Make sure these are set in your Lovable/Supabase project:

1. **Supabase Dashboard → Project Settings → API**
   - Copy your project URL
   - Copy your anon/public key
   - Copy your service role key (for cron)

2. **Supabase Dashboard → Edge Functions → Settings**
   - Add `FIRECRAWL_API_KEY` secret
   - Deploy all 4 edge functions

3. **Supabase Dashboard → Database → Extensions**
   - Enable `pg_cron`
   - Enable `pg_net` (for HTTP requests)

4. **Run Migrations**
   - Apply all 3 migration files in order
   - Verify cron jobs are scheduled

## Deployment Checklist

- [ ] All 4 edge functions deployed
- [ ] All 3 migrations applied
- [ ] `FIRECRAWL_API_KEY` environment variable set
- [ ] `pg_cron` extension enabled
- [ ] `pg_net` extension enabled
- [ ] Cron jobs visible in `SELECT * FROM cron.job;`
- [ ] Team schedule URLs updated in database
- [ ] Manual trigger tested from admin panel
- [ ] Activity log displaying correctly
- [ ] Standings showing ties correctly
- [ ] ScrapeStatusCard showing next scrape time

## Troubleshooting

**"Function not found" error:**
- Verify edge function is deployed
- Check function name matches exactly
- Ensure you're using the correct Supabase client

**"Unauthorized" error:**
- Check authentication headers
- Verify user has admin role (if using RLS)
- Use service role key for cron jobs

**Scraper returns empty results:**
- Test Firecrawl API key
- Check team URLs are correct
- Verify parser matches website structure
- Look at activity_log for error details

**Ties not displaying:**
- Verify migration applied: `SELECT is_tie FROM games LIMIT 1;`
- Check component is reading `is_tie` field
- Ensure standings calculation includes ties
