-- The legacy CheckName guard rejected all Auth signups unless called by a
-- private provisioning path. Username/password signup now uses Supabase Auth
-- directly, so remove only that blocking trigger. Keep profile creation hooks.
drop trigger if exists checkname_restrict_signup on auth.users;