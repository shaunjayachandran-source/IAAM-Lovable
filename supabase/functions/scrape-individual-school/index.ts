import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface ParsedGame {
  date: Date;
  opponent: string;
  homeAway: 'home' | 'away';
  score?: {
    team: number;
    opponent: number;
  };
  status: 'completed' | 'scheduled';
}

interface Team {
  id: string;
  code: string;
  name: string;
  short_name: string;
  schedule_url: string | null;
}

const teamMappings: Record<string, string[]> = {
  'spalding': ['archbishop spalding', 'spalding', 'arch spalding', 'archbp spalding'],
  'sttimothys': ["st. timothy's", 'st timothy', 'st. timothy', 'sttimothy', 'st timothys', 'saints'],
  'stmarys': ["st. mary's", 'st mary', 'st. mary', 'stmary', 'st marys', 'saints'],
  'rolandpark': ['roland park', 'rpcs', 'roland park country'],
  'mcdonogh': ['mcdonogh', 'mcdonough'],
  'stfrances': ['st. frances', 'st frances', 'stfrances', 'panthers'],
  'pallotti': ['st. vincent pallotti', 'pallotti', 'st vincent pallotti', 'panthers'],
  'mtdesales': ['mount de sales', 'mt de sales', 'mt. de sales', 'mtdesales', 'sailors'],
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

// Parser for Finalsite-based schedules (Spalding, St. Timothy's, St. Mary's)
function parseFinalsiteSchedule(html: string, teamCode: string): ParsedGame[] {
  const games: ParsedGame[] = [];

  // Finalsite uses a specific table structure
  // Look for patterns like: "Dec 10, 2024" followed by opponent and score
  const gameRegex = /<tr[^>]*>[\s\S]*?<td[^>]*>([^<]+)<\/td>[\s\S]*?<td[^>]*>([^<]+)<\/td>[\s\S]*?<td[^>]*>([^<]*)<\/td>/gi;

  let match;
  while ((match = gameRegex.exec(html)) !== null) {
    const dateStr = match[1]?.trim();
    const opponentStr = match[2]?.trim();
    const resultStr = match[3]?.trim();

    if (!dateStr || !opponentStr) continue;

    const date = new Date(dateStr);
    if (isNaN(date.getTime())) continue;

    // Determine home/away and opponent
    const isHome = opponentStr.toLowerCase().includes('vs') || !opponentStr.toLowerCase().includes('@');
    const opponentName = opponentStr.replace(/vs\.?|@/gi, '').trim();
    const opponentCode = findTeamCode(opponentName);

    if (!opponentCode) continue; // Only track games against IAAM teams

    // Parse score if exists (format: "W 45-30" or "L 30-45")
    const scoreMatch = resultStr.match(/([WL])\s*(\d+)\s*-\s*(\d+)/i);

    const game: ParsedGame = {
      date,
      opponent: opponentCode,
      homeAway: isHome ? 'home' : 'away',
      status: scoreMatch ? 'completed' : 'scheduled',
    };

    if (scoreMatch) {
      const won = scoreMatch[1].toUpperCase() === 'W';
      const score1 = parseInt(scoreMatch[2]);
      const score2 = parseInt(scoreMatch[3]);

      game.score = {
        team: won ? score1 : score2,
        opponent: won ? score2 : score1,
      };
    }

    games.push(game);
  }

  return games;
}

// Parser for McDonogh schedule
function parseMcDonoghSchedule(html: string, teamCode: string): ParsedGame[] {
  const games: ParsedGame[] = [];

  // McDonogh has a custom athletics platform
  // Look for game entries in their format
  const gameRegex = /<div class="game-item"[\s\S]*?data-date="([^"]*)"[\s\S]*?<span class="opponent">([^<]+)<\/span>[\s\S]*?<span class="score">([^<]*)<\/span>/gi;

  let match;
  while ((match = gameRegex.exec(html)) !== null) {
    const dateStr = match[1]?.trim();
    const opponentStr = match[2]?.trim();
    const scoreStr = match[3]?.trim();

    if (!dateStr || !opponentStr) continue;

    const date = new Date(dateStr);
    if (isNaN(date.getTime())) continue;

    const opponentCode = findTeamCode(opponentStr);
    if (!opponentCode) continue;

    const isHome = !opponentStr.toLowerCase().includes('@');
    const scoreMatch = scoreStr.match(/(\d+)\s*-\s*(\d+)/);

    const game: ParsedGame = {
      date,
      opponent: opponentCode,
      homeAway: isHome ? 'home' : 'away',
      status: scoreMatch ? 'completed' : 'scheduled',
    };

    if (scoreMatch) {
      game.score = {
        team: parseInt(scoreMatch[1]),
        opponent: parseInt(scoreMatch[2]),
      };
    }

    games.push(game);
  }

  return games;
}

// Parser for RankOne schedules (likely St. Frances)
function parseRankOneSchedule(html: string, teamCode: string): ParsedGame[] {
  const games: ParsedGame[] = [];

  // RankOne has a table-based layout
  const rowRegex = /<tr[^>]*>[\s\S]*?<td[^>]*>([^<]+)<\/td>[\s\S]*?<td[^>]*>([^<]+)<\/td>[\s\S]*?<td[^>]*>([^<]*)<\/td>/gi;

  let match;
  while ((match = rowRegex.exec(html)) !== null) {
    const dateStr = match[1]?.trim();
    const opponentStr = match[2]?.trim();
    const resultStr = match[3]?.trim();

    if (!dateStr || !opponentStr) continue;

    const date = new Date(dateStr);
    if (isNaN(date.getTime())) continue;

    const opponentCode = findTeamCode(opponentStr);
    if (!opponentCode) continue;

    const isHome = opponentStr.includes('vs') || !opponentStr.includes('@');
    const scoreMatch = resultStr.match(/(\d+)\s*-\s*(\d+)/);

    const game: ParsedGame = {
      date,
      opponent: opponentCode,
      homeAway: isHome ? 'home' : 'away',
      status: scoreMatch ? 'completed' : 'scheduled',
    };

    if (scoreMatch) {
      game.score = {
        team: parseInt(scoreMatch[1]),
        opponent: parseInt(scoreMatch[2]),
      };
    }

    games.push(game);
  }

  return games;
}

// Parser for RPCS schedule
function parseRPCSSchedule(html: string, teamCode: string): ParsedGame[] {
  const games: ParsedGame[] = [];

  // RPCS uses a custom athletics platform
  // Similar to Finalsite but with different class names
  const gameRegex = /<div class="event"[\s\S]*?<time[^>]*datetime="([^"]*)"[\s\S]*?<div class="opponent">([^<]+)<\/div>[\s\S]*?<div class="score">([^<]*)<\/div>/gi;

  let match;
  while ((match = gameRegex.exec(html)) !== null) {
    const dateStr = match[1]?.trim();
    const opponentStr = match[2]?.trim();
    const scoreStr = match[3]?.trim();

    if (!dateStr || !opponentStr) continue;

    const date = new Date(dateStr);
    if (isNaN(date.getTime())) continue;

    const opponentCode = findTeamCode(opponentStr);
    if (!opponentCode) continue;

    const isHome = !opponentStr.toLowerCase().includes('@');
    const scoreMatch = scoreStr.match(/(\d+)\s*-\s*(\d+)/);

    const game: ParsedGame = {
      date,
      opponent: opponentCode,
      homeAway: isHome ? 'home' : 'away',
      status: scoreMatch ? 'completed' : 'scheduled',
    };

    if (scoreMatch) {
      game.score = {
        team: parseInt(scoreMatch[1]),
        opponent: parseInt(scoreMatch[2]),
      };
    }

    games.push(game);
  }

  return games;
}

function parseSchedule(html: string, teamCode: string, url: string): ParsedGame[] {
  // Determine which parser to use based on URL
  if (url.includes('archbishopspalding.org') || url.includes('stt.org') || url.includes('stmarysannapolis.org')) {
    return parseFinalsiteSchedule(html, teamCode);
  } else if (url.includes('mcdonogh.org')) {
    return parseMcDonoghSchedule(html, teamCode);
  } else if (url.includes('rankone.com')) {
    return parseRankOneSchedule(html, teamCode);
  } else if (url.includes('rpcs.org')) {
    return parseRPCSSchedule(html, teamCode);
  }

  // Fallback: try all parsers
  let games = parseFinalsiteSchedule(html, teamCode);
  if (games.length === 0) games = parseMcDonoghSchedule(html, teamCode);
  if (games.length === 0) games = parseRankOneSchedule(html, teamCode);
  if (games.length === 0) games = parseRPCSSchedule(html, teamCode);

  return games;
}

async function processSchoolGame(
  supabase: SupabaseClient,
  teams: Team[],
  team: Team,
  game: ParsedGame
): Promise<'added' | 'updated' | 'exists' | 'skipped' | 'conflict'> {

  const opponentTeam = teams.find(t => t.code === game.opponent);
  if (!opponentTeam) return 'skipped';

  const homeTeam = game.homeAway === 'home' ? team : opponentTeam;
  const awayTeam = game.homeAway === 'home' ? opponentTeam : team;

  // Check if game exists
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
    const existing = existingGames[0] as any;

    if (existing.manually_overridden) {
      return 'exists';
    }

    // Check for conflicts
    if (game.score && existing.status === 'completed') {
      const homeScore = game.homeAway === 'home' ? game.score.team : game.score.opponent;
      const awayScore = game.homeAway === 'home' ? game.score.opponent : game.score.team;

      if (existing.home_score !== homeScore || existing.away_score !== awayScore) {
        console.warn(`CONFLICT: ${team.short_name} reports different score for ${homeTeam.short_name} vs ${awayTeam.short_name}`);
        return 'conflict';
      }
    }

    // Update if we have new score data
    if (game.status === 'completed' && existing.status === 'scheduled' && game.score) {
      const homeScore = game.homeAway === 'home' ? game.score.team : game.score.opponent;
      const awayScore = game.homeAway === 'home' ? game.score.opponent : game.score.team;
      const isTie = homeScore === awayScore;

      const { error } = await supabase
        .from('games')
        .update({
          status: 'completed',
          home_score: homeScore,
          away_score: awayScore,
          is_tie: isTie,
          scraped_at: new Date().toISOString(),
          source: `school-scraped-${team.code}`,
        })
        .eq('id', existing.id);

      if (error) {
        console.error('Error updating game:', error);
        return 'skipped';
      }

      return 'updated';
    }

    return 'exists';
  }

  // Insert new game
  if (!game.score && game.status === 'scheduled') {
    const { error } = await supabase
      .from('games')
      .insert({
        home_team_id: homeTeam.id,
        away_team_id: awayTeam.id,
        game_date: game.date.toISOString(),
        status: 'scheduled',
        source: `school-scraped-${team.code}`,
        scraped_at: new Date().toISOString(),
      });

    if (error) {
      console.error('Error inserting scheduled game:', error);
      return 'skipped';
    }

    return 'added';
  }

  if (game.score && game.status === 'completed') {
    const homeScore = game.homeAway === 'home' ? game.score.team : game.score.opponent;
    const awayScore = game.homeAway === 'home' ? game.score.opponent : game.score.team;
    const isTie = homeScore === awayScore;

    const { error } = await supabase
      .from('games')
      .insert({
        home_team_id: homeTeam.id,
        away_team_id: awayTeam.id,
        game_date: game.date.toISOString(),
        status: 'completed',
        home_score: homeScore,
        away_score: awayScore,
        is_tie: isTie,
        source: `school-scraped-${team.code}`,
        scraped_at: new Date().toISOString(),
      });

    if (error) {
      console.error('Error inserting completed game:', error);
      return 'skipped';
    }

    return 'added';
  }

  return 'skipped';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const firecrawlApiKey = Deno.env.get('FIRECRAWL_API_KEY');

  if (!firecrawlApiKey) {
    return new Response(
      JSON.stringify({ success: false, error: 'Firecrawl API key not configured' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    // Get team code from request body
    const { teamCode } = await req.json();

    if (!teamCode) {
      return new Response(
        JSON.stringify({ success: false, error: 'teamCode required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Starting scrape for team: ${teamCode}`);

    // Get team details
    const { data: teams, error: teamsError } = await supabase
      .from('teams')
      .select('*');

    if (teamsError) throw teamsError;

    const team = teams.find((t: Team) => t.code === teamCode);
    if (!team || !team.schedule_url) {
      return new Response(
        JSON.stringify({ success: false, error: 'Team not found or no schedule URL' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Scraping ${team.name} from ${team.schedule_url}`);

    // Scrape the school's schedule page
    const scrapeResponse = await fetch('https://api.firecrawl.dev/v1/scrape', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${firecrawlApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: team.schedule_url,
        formats: ['html', 'markdown'],
        onlyMainContent: true,
      }),
    });

    if (!scrapeResponse.ok) {
      const errorText = await scrapeResponse.text();
      throw new Error(`Scrape failed: ${errorText}`);
    }

    const scrapeData = await scrapeResponse.json();
    const html = scrapeData.data?.html || '';

    console.log(`Got ${html.length} chars of HTML`);

    // Parse games
    const games = parseSchedule(html, teamCode, team.schedule_url);
    console.log(`Parsed ${games.length} games for ${team.short_name}`);

    let gamesAdded = 0;
    let gamesUpdated = 0;
    let conflicts = 0;

    for (const game of games) {
      const result = await processSchoolGame(supabase, teams as Team[], team, game);
      if (result === 'added') gamesAdded++;
      if (result === 'updated') gamesUpdated++;
      if (result === 'conflict') conflicts++;
    }

    // Log activity
    await supabase.from('activity_log').insert({
      action: 'school_scrape',
      message: `${team.short_name} scrape: ${gamesAdded} added, ${gamesUpdated} updated${conflicts > 0 ? `, ${conflicts} conflicts` : ''}`,
      details: { teamCode, gamesAdded, gamesUpdated, conflicts, totalParsed: games.length },
    });

    console.log(`Scrape complete for ${team.short_name}: ${gamesAdded} added, ${gamesUpdated} updated, ${conflicts} conflicts`);

    return new Response(
      JSON.stringify({
        success: true,
        teamCode,
        teamName: team.short_name,
        gamesAdded,
        gamesUpdated,
        conflicts,
        totalParsed: games.length,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Scrape error:', error);

    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
