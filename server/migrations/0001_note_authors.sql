-- Existing creation timestamps are retained. Older authors remain unknown.
ALTER TABLE records ADD COLUMN author TEXT;
