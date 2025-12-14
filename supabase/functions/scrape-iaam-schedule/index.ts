import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ParsedGame {
  date: Date;
  homeTeamCode: string;
  awayTeamCode: string;
  homeScore: number | null;
  awayScore: number | null;
  status: 'completed' | 'scheduled';
}

interface Team {
  id: string;
  code: string;
  name: string;
  short_name: string;
  schedule_url: string | null;
}

interface GameRow {
  id: string;
  home_team_id: string;
  away_team_id: string;
  game_date: string;
  home_score: number | null;
  away_score: number | null;
  status: string;
  manually_overridden: boolean | null;
  source: string;
  is_tie: boolean | null;
}

// Our 8 IAAM teams and their aliases for matching
const teamMappings: Record<string, string[]> = {
  'spalding': ['archbishop spalding', 'spalding', 'arch spalding'],
  'sttimothys': ["st. timothy's", 'st timothy', 'st. timothy', 'sttimothy', 'st timothys'],
  'stmarys': ["st. mary's", 'st mary', 'st. mary', 'stmary', 'st marys'],
  'rolandpark': ['roland park', 'rpcs', 'roland park country'],
  'mcdonogh': ['mcdonogh', 'mcdonough'],
  'stfrances': ['st. frances', 'st frances', 'stfrances'],
  'pallotti': ['st. vincent pallotti', 'pallotti', 'st vincent pallotti'],
  'mtdesales': ['mount de sales', 'mt de sales', 'mt. de sales', 'mtdesales'],
};

function findTeamCode(name: string): string | null {
  const lowerName = name.toLowerCase().trim();

  for (const [code, aliases] of Object.entries(teamMappings)) {
    for (const alias of aliases) {
      if (lowerName.includes(alias)) {
        return code;
      }
    }
  }
  return null;
}

function parseIAAMSchedule(markdown: string): ParsedGame[] {
  const games: ParsedGame[] = [];
  const lines = markdown.split('\n');

  // The IAAM format is a markdown table with columns:
  // Date | Home | Results | Away | Time | Court | Match Type
  // Date format: [2025-11-24 16:30:00November 24, 2025]
  // Results format: [35 - 35] for completed, [-] for scheduled

  for (const line of lines) {
    if (!line.includes('|')) continue;

    // Parse the date from format like [2025-12-10 16:30:00December 10, 2025]
    const dateMatch = line.match(/\[(\d{4}-\d{2}-\d{2})\s+\d{2}:\d{2}:\d{2}/);
    if (!dateMatch) continue;

    const gameDate = new Date(dateMatch[1] + 'T12:00:00Z');

    // Split by | and extract team names
    const cells = line.split('|').map(c => c.trim());
    if (cells.length < 5) continue;

    // Home team is in column after date, Away team is after Results
    // Extract team names from markdown links like [Archbishop Spalding JV ![...]](...)
    const homeCell = cells[1] || '';
    const resultsCell = cells[2] || '';
    const awayCell = cells[3] || '';

    // Extract team name from link text (before the image)
    const homeNameMatch = homeCell.match(/\[([^\]!]+?)(?:\s*!\[|JV\s*!\[|\])/);
    const awayNameMatch = awayCell.match(/\[([^\]!]+?)(?:\s*!\[|JV\s*!\[|\])/) || awayCell.match(/!\[[^\]]*\]\([^)]*\)\s*([^\]]+)\]/);

    let homeName = homeNameMatch ? homeNameMatch[1].replace(' JV', '').trim() : '';
    let awayName = awayNameMatch ? awayNameMatch[1].replace(' JV', '').trim() : '';

    // Also try alternate format: [![](img) Team Name](link)
    if (!awayName) {
      const altMatch = awayCell.match(/!\[[^\]]*\][^\]]*\]\s*([A-Za-z\s.']+?)(?:\s*JV)?\]/);
      if (altMatch) awayName = altMatch[1].trim();
    }

    // Fallback: extract any recognizable team name from the cells
    if (!homeName) {
      const homeCode = findTeamCode(homeCell);
      if (homeCode) homeName = homeCode;
    }
    if (!awayName) {
      const awayCode = findTeamCode(awayCell);
      if (awayCode) awayName = awayCode;
    }

    const homeTeamCode = findTeamCode(homeName) || findTeamCode(homeCell);
    const awayTeamCode = findTeamCode(awayName) || findTeamCode(awayCell);

    // Only include games where BOTH teams are in our 8-team league
    if (!homeTeamCode || !awayTeamCode) continue;

    // Parse the score from Results column
    const scoreMatch = resultsCell.match(/(\d{1,3})\s*[-–—]\s*(\d{1,3})/);

    const game: ParsedGame = {
      date: gameDate,
      homeTeamCode,
      awayTeamCode,
      homeScore: scoreMatch ? parseInt(scoreMatch[1]) : null,
      awayScore: scoreMatch ? parseInt(scoreMatch[2]) : null,
      status: scoreMatch ? 'completed' : 'scheduled',
    };

    games.push(game);
  }

  return games;
}

async function processGame(
  supabase: SupabaseClient,
  teams: Team[],
  game: ParsedGame
): Promise<'added' | 'updated' | 'exists' | 'skipped'> {

  const homeTeam = teams.find(t => t.code === game.homeTeamCode);
  const awayTeam = teams.find(t => t.code === game.awayTeamCode);

  if (!homeTeam || !awayTeam) {
    console.log(`Could not find teams: ${game.homeTeamCode} vs ${game.awayTeamCode}`);
    return 'skipped';
  }

  // Check if this game already exists
  const startOfDay = new Date(game.date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(game.date);
  endOfDay.setHours(23, 59, 59, 999);

  const { data: existingGames } = await supabase
    .from('games')
    .select('*')
    .gte('game_date', startOfDay.toISOString())
    .lte('game_date', endOfDay.toISOString())
    .or(`and(home_team_id.eq.${homeTeam.id},away_team_id.eq.${awayTeam.id}),and(home_team_id.eq.${awayTeam.id},away_team_id.eq.${homeTeam.id})`);

  if (existingGames && existingGames.length > 0) {
    const existing = existingGames[0] as GameRow;

    // If manually overridden, don't update
    if (existing.manually_overridden) {
      console.log(`Game ${homeTeam.short_name} vs ${awayTeam.short_name} is manually overridden, skipping`);
      return 'exists';
    }

    // Update if new data has scores and existing doesn't
    if (game.status === 'completed' && existing.status === 'scheduled') {
      // Match the existing home/away orientation
      let updateHomeScore = game.homeScore;
      let updateAwayScore = game.awayScore;

      if (existing.home_team_id !== homeTeam.id) {
        // Swap scores if the existing game has teams reversed
        updateHomeScore = game.awayScore;
        updateAwayScore = game.homeScore;
      }

      // Check if it's a tie
      const isTie = updateHomeScore === updateAwayScore;

      const { error } = await supabase
        .from('games')
        .update({
          status: 'completed',
          home_score: updateHomeScore,
          away_score: updateAwayScore,
          is_tie: isTie,
          scraped_at: new Date().toISOString(),
          source: 'auto-scraped',
        })
        .eq('id', existing.id);

      if (error) {
        console.error('Error updating game:', error);
        return 'skipped';
      }

      console.log(`Updated game ${existing.id} with scores: ${updateHomeScore}-${updateAwayScore}${isTie ? ' (TIE)' : ''}`);
      return 'updated';
    }

    return 'exists';
  }

  // Check if it's a tie
  const isTie = game.status === 'completed' && game.homeScore !== null && game.awayScore !== null && game.homeScore === game.awayScore;

  // Insert new game
  const { error } = await supabase
    .from('games')
    .insert({
      home_team_id: homeTeam.id,
      away_team_id: awayTeam.id,
      game_date: game.date.toISOString(),
      status: game.status,
      home_score: game.status === 'completed' ? game.homeScore : null,
      away_score: game.status === 'completed' ? game.awayScore : null,
      is_tie: isTie,
      source: 'auto-scraped',
      scraped_at: new Date().toISOString(),
    });

  if (error) {
    console.error('Error inserting game:', error);
    return 'skipped';
  }

  console.log(`Added new game: ${homeTeam.short_name} vs ${awayTeam.short_name} (${game.status}${game.status === 'completed' ? ` ${game.homeScore}-${game.awayScore}` : ''}${isTie ? ' TIE' : ''})`);
  return 'added';
}

function getNextScrapeTime(): Date {
  const now = new Date();
  const estOffset = -5 * 60; // EST is UTC-5
  const utcNow = now.getTime() + (now.getTimezoneOffset() * 60000);
  const estNow = new Date(utcNow + (estOffset * 60000));

  const hour = estNow.getHours();

  // Scrape times: 6 AM, 12 PM, 10 PM EST
  let nextHour: number;
  if (hour < 6) nextHour = 6;
  else if (hour < 12) nextHour = 12;
  else if (hour < 22) nextHour = 22;
  else {
    // Next day at 6 AM
    const tomorrow = new Date(estNow);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(6, 0, 0, 0);
    return tomorrow;
  }

  const nextScrape = new Date(estNow);
  nextScrape.setHours(nextHour, 0, 0, 0);
  return nextScrape;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const firecrawlApiKey = Deno.env.get('FIRECRAWL_API_KEY');

  if (!firecrawlApiKey) {
    console.error('FIRECRAWL_API_KEY not configured');
    return new Response(
      JSON.stringify({ success: false, error: 'Firecrawl API key not configured' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    console.log('Starting IAAM schedule scrape...');

    // Scrape the central IAAM JV schedule page
    const scheduleUrl = 'https://iaamsports.com/basketball/jv-schedule/';

    console.log(`Scraping IAAM schedule from ${scheduleUrl}`);

    const scrapeResponse = await fetch('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${firecrawlApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: scheduleUrl,
        formats: ['markdown'],
        onlyMainContent: false,
      }),
    });

    if (!scrapeResponse.ok) {
      const errorText = await scrapeResponse.text();
      console.error('Firecrawl error:', errorText);
      throw new Error(`Scrape failed: ${errorText}`);
    }

    const scrapeData = await scrapeResponse.json();
    const markdown = scrapeData.data?.markdown || '';

    console.log(`Got ${markdown.length} chars of markdown`);

    // Get all teams
    const { data: teams, error: teamsError } = await supabase
      .from('teams')
      .select('*');

    if (teamsError) {
      console.error('Error fetching teams:', teamsError);
      throw teamsError;
    }

    // Parse games from IAAM schedule
    const games = parseIAAMSchedule(markdown);
    console.log(`Parsed ${games.length} games involving our 8 teams`);

    let gamesAdded = 0;
    let gamesUpdated = 0;

    // Process each game
    for (const game of games) {
      const result = await processGame(supabase, teams as Team[], game);
      if (result === 'added') gamesAdded++;
      if (result === 'updated') gamesUpdated++;
    }

    // Update scrape status
    const { error: statusError } = await supabase
      .from('scrape_status')
      .upsert({
        id: '00000000-0000-0000-0000-000000000001',
        last_scrape_at: new Date().toISOString(),
        next_scrape_at: getNextScrapeTime().toISOString(),
        games_added_today: gamesAdded + gamesUpdated,
        conflicts_detected: 0,
        last_error: null,
        updated_at: new Date().toISOString(),
      });

    if (statusError) {
      console.error('Error updating scrape status:', statusError);
    }

    // Log the activity
    await supabase.from('activity_log').insert({
      action: 'auto_scrape',
      message: `IAAM scrape completed: ${gamesAdded} added, ${gamesUpdated} updated`,
      details: { gamesAdded, gamesUpdated, totalParsed: games.length },
    });

    console.log(`Scrape complete: ${gamesAdded} added, ${gamesUpdated} updated`);

    return new Response(
      JSON.stringify({
        success: true,
        gamesAdded,
        gamesUpdated,
        totalParsed: games.length,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Scrape error:', error);

    // Update scrape status with error
    await supabase
      .from('scrape_status')
      .upsert({
        id: '00000000-0000-0000-0000-000000000001',
        last_scrape_at: new Date().toISOString(),
        next_scrape_at: getNextScrapeTime().toISOString(),
        last_error: error instanceof Error ? error.message : 'Unknown error',
        updated_at: new Date().toISOString(),
      });

    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
