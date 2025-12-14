-- Add tie support to games table
-- This allows tracking games that end in a tie (like RPCS vs Spalding)

ALTER TABLE games
ADD COLUMN IF NOT EXISTS is_tie BOOLEAN DEFAULT FALSE;

-- Add check constraint to ensure tie logic is valid
-- If is_tie is true, home_score must equal away_score
ALTER TABLE games
ADD CONSTRAINT check_tie_scores
CHECK (
  (is_tie = FALSE) OR
  (is_tie = TRUE AND home_score IS NOT NULL AND away_score IS NOT NULL AND home_score = away_score)
);

-- Update existing games where scores are equal to mark as ties
UPDATE games
SET is_tie = TRUE
WHERE home_score IS NOT NULL
  AND away_score IS NOT NULL
  AND home_score = away_score
  AND status = 'completed';

-- Add comment for documentation
COMMENT ON COLUMN games.is_tie IS 'Indicates if the game ended in a tie (true when home_score = away_score)';
