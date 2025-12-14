import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    // Verify the user is authenticated (optional - add auth check here)
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get scrape type from request
    const { scrapeType, teamCode } = await req.json();

    console.log(`Manual scrape triggered: ${scrapeType}${teamCode ? ` for ${teamCode}` : ''}`);

    let result;

    switch (scrapeType) {
      case 'iaam':
        // Trigger IAAM scraper
        console.log('Triggering IAAM scraper...');
        const iaamResponse = await fetch(
          `${supabaseUrl}/functions/v1/scrape-iaam-schedule`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${supabaseServiceKey}`,
              'Content-Type': 'application/json',
            },
          }
        );

        if (!iaamResponse.ok) {
          const errorText = await iaamResponse.text();
          throw new Error(`IAAM scrape failed: ${errorText}`);
        }

        result = await iaamResponse.json();
        break;

      case 'school':
        // Trigger individual school scraper
        if (!teamCode) {
          return new Response(
            JSON.stringify({ success: false, error: 'teamCode required for school scrape' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        console.log(`Triggering school scraper for ${teamCode}...`);
        const schoolResponse = await fetch(
          `${supabaseUrl}/functions/v1/scrape-individual-school`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${supabaseServiceKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ teamCode }),
          }
        );

        if (!schoolResponse.ok) {
          const errorText = await schoolResponse.text();
          throw new Error(`School scrape failed: ${errorText}`);
        }

        result = await schoolResponse.json();
        break;

      case 'all':
        // Trigger all scrapers (IAAM + all schools)
        console.log('Triggering all scrapers...');

        // First run IAAM scraper
        const allIaamResponse = await fetch(
          `${supabaseUrl}/functions/v1/scrape-iaam-schedule`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${supabaseServiceKey}`,
              'Content-Type': 'application/json',
            },
          }
        );

        const iaamResult = allIaamResponse.ok ? await allIaamResponse.json() : { success: false };

        // Wait 2 seconds
        await new Promise(resolve => setTimeout(resolve, 2000));

        // Then run all schools scraper
        const allSchoolsResponse = await fetch(
          `${supabaseUrl}/functions/v1/scrape-all-schools`,
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${supabaseServiceKey}`,
              'Content-Type': 'application/json',
            },
          }
        );

        const schoolsResult = allSchoolsResponse.ok ? await allSchoolsResponse.json() : { success: false };

        result = {
          success: iaamResult.success && schoolsResult.success,
          iaam: iaamResult,
          schools: schoolsResult,
          totalAdded: (iaamResult.gamesAdded || 0) + (schoolsResult.totalAdded || 0),
          totalUpdated: (iaamResult.gamesUpdated || 0) + (schoolsResult.totalUpdated || 0),
        };
        break;

      default:
        return new Response(
          JSON.stringify({ success: false, error: 'Invalid scrapeType. Use: iaam, school, or all' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    // Log the manual trigger
    await supabase.from('activity_log').insert({
      action: 'manual_scrape',
      message: `Manual scrape triggered: ${scrapeType}${teamCode ? ` (${teamCode})` : ''}`,
      details: { scrapeType, teamCode, result },
    });

    console.log(`Manual scrape completed: ${scrapeType}`);

    return new Response(
      JSON.stringify({
        success: true,
        scrapeType,
        result,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Manual scrape error:', error);

    // Log error
    await supabase.from('activity_log').insert({
      action: 'manual_scrape_error',
      message: `Manual scrape failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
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
