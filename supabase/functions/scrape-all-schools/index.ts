import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface Team {
  id: string;
  code: string;
  name: string;
  short_name: string;
  schedule_url: string | null;
}

interface ScrapeResult {
  teamCode: string;
  teamName: string;
  success: boolean;
  gamesAdded?: number;
  gamesUpdated?: number;
  conflicts?: number;
  totalParsed?: number;
  error?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    console.log('Starting orchestrated scrape of all schools...');

    // Get all teams with schedule URLs
    const { data: teams, error: teamsError } = await supabase
      .from('teams')
      .select('*')
      .not('schedule_url', 'is', null);

    if (teamsError) throw teamsError;

    console.log(`Found ${teams.length} teams with schedule URLs`);

    const results: ScrapeResult[] = [];
    let totalAdded = 0;
    let totalUpdated = 0;
    let totalConflicts = 0;

    // Scrape each school sequentially to avoid rate limiting
    for (const team of teams as Team[]) {
      console.log(`\n=== Scraping ${team.short_name} ===`);

      try {
        // Call the individual school scraper function
        const scrapeResponse = await fetch(
          `${supabaseUrl}/functions/v1/scrape-individual-school`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${supabaseServiceKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ teamCode: team.code }),
          }
        );

        if (!scrapeResponse.ok) {
          const errorText = await scrapeResponse.text();
          console.error(`Failed to scrape ${team.short_name}:`, errorText);
          results.push({
            teamCode: team.code,
            teamName: team.short_name,
            success: false,
            error: errorText,
          });
          continue;
        }

        const scrapeData = await scrapeResponse.json();

        results.push({
          teamCode: team.code,
          teamName: team.short_name,
          success: scrapeData.success,
          gamesAdded: scrapeData.gamesAdded || 0,
          gamesUpdated: scrapeData.gamesUpdated || 0,
          conflicts: scrapeData.conflicts || 0,
          totalParsed: scrapeData.totalParsed || 0,
        });

        totalAdded += scrapeData.gamesAdded || 0;
        totalUpdated += scrapeData.gamesUpdated || 0;
        totalConflicts += scrapeData.conflicts || 0;

        console.log(`✓ ${team.short_name}: ${scrapeData.gamesAdded} added, ${scrapeData.gamesUpdated} updated`);

        // Wait 2 seconds between schools to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 2000));

      } catch (error) {
        console.error(`Error scraping ${team.short_name}:`, error);
        results.push({
          teamCode: team.code,
          teamName: team.short_name,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    // Update scrape status
    const { error: statusError } = await supabase
      .from('scrape_status')
      .upsert({
        id: '00000000-0000-0000-0000-000000000002', // Different ID from IAAM scraper
        last_scrape_at: new Date().toISOString(),
        games_added_today: totalAdded + totalUpdated,
        conflicts_detected: totalConflicts,
        last_error: totalConflicts > 0 ? `${totalConflicts} conflicts detected` : null,
        updated_at: new Date().toISOString(),
      });

    if (statusError) {
      console.error('Error updating scrape status:', statusError);
    }

    // Log the activity
    await supabase.from('activity_log').insert({
      action: 'all_schools_scrape',
      message: `All schools scraped: ${totalAdded} added, ${totalUpdated} updated, ${totalConflicts} conflicts`,
      details: {
        totalAdded,
        totalUpdated,
        totalConflicts,
        schoolsScraped: teams.length,
        results
      },
    });

    const successCount = results.filter(r => r.success).length;
    console.log(`\n=== Scrape Complete ===`);
    console.log(`Schools scraped: ${successCount}/${teams.length}`);
    console.log(`Total added: ${totalAdded}`);
    console.log(`Total updated: ${totalUpdated}`);
    console.log(`Total conflicts: ${totalConflicts}`);

    return new Response(
      JSON.stringify({
        success: true,
        schoolsScraped: teams.length,
        successfulScrapes: successCount,
        totalAdded,
        totalUpdated,
        totalConflicts,
        results,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Orchestration error:', error);

    // Log error
    await supabase.from('activity_log').insert({
      action: 'all_schools_scrape_error',
      message: `Scrape orchestration failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      details: { error: error instanceof Error ? error.message : 'Unknown error' },
    });

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
