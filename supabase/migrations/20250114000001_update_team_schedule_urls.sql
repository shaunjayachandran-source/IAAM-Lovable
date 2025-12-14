-- Update team schedule URLs with specific JV Girls Basketball pages

UPDATE teams
SET schedule_url = 'https://www.archbishopspalding.org/Team-Detail?Team=166739&SeasonLabel=2025%20-%202026'
WHERE code = 'spalding';

UPDATE teams
SET schedule_url = 'https://www.stt.org/team-detail?fromId=261562&Team=150931&SeasonLabel=2025%20-%202026&siteId=1434'
WHERE code = 'sttimothys';

UPDATE teams
SET schedule_url = 'https://www.stmarysannapolis.org/Team-Detail?fromId=190022&Team=150439&SeasonLabel=2025%20-%202026&siteId=874'
WHERE code = 'stmarys';

UPDATE teams
SET schedule_url = 'https://www.rpcs.org/experience/athletics/team-pages/team-details-clone/~athletics-team-id/141'
WHERE code = 'rolandpark';

UPDATE teams
SET schedule_url = 'https://www.mcdonogh.org/athletics/teams-schedules/sport/girls-basketball/girls-junior-varsity-basketball/2942'
WHERE code = 'mcdonogh';

-- Note: The RankOne URL needs to be identified - likely St. Frances or Pallotti
-- Temporarily assigning to stfrances, verify and update as needed
UPDATE teams
SET schedule_url = 'https://app.rankone.com/Schedules/View_Schedule_Web.aspx?P=0&D=399452E6-5049-479E-8589-90DBBD03E2BD&S=4955&Sp=26&Tm=89719&L=2'
WHERE code = 'stfrances';

-- TODO: Need URLs for the remaining schools:
-- pallotti (if stfrances has the RankOne URL, pallotti needs one)
-- mtdesales (needs URL)

COMMENT ON COLUMN teams.schedule_url IS 'Direct URL to the team JV Girls Basketball schedule page for 2025-2026 season';
