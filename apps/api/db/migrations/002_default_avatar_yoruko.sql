-- The ASUKA.EXE avatar ("default") is no longer available: YORUKO.EXE is the new default.

ALTER TABLE users ALTER COLUMN avatar SET DEFAULT 'yoruko';

-- Users who still had the old avatar get the new default
UPDATE users SET avatar = 'yoruko', updated_at = now() WHERE avatar = 'default';
