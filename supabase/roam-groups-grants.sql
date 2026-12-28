-- The table must retain its account-scoped RLS policies.
-- These grants let signed-in users reach the table through Supabase's REST API;
-- RLS continues to decide which rows each account can read or change.
grant select, insert, update, delete on table public.roam_groups to authenticated;
