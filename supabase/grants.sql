-- ==============================================================================
-- AETHERON PROTOCOL — API ROLE GRANTS (LOCKED-DOWN PRODUCTION MODEL)
--
-- IMPORTANT: This file MUST match the security model in schema.sql §0.
-- The anon/authenticated API roles get SELECT only. ALL point/telemetry mutations
-- happen exclusively through SECURITY DEFINER RPCs (record_node_heartbeat,
-- apply_referral_commission, link_referral_signup, set_node_connection) or the
-- signup trigger, which run as the table owner and bypass these grants.
--
-- The ONLY direct client write allowed is the payout wallet on the user's own
-- profile row (column-level UPDATE(wallet_address)).
--
-- DO NOT add INSERT/UPDATE/DELETE on the tokenomics tables here — that would
-- bypass the RPC-only model and let a client forge points/telemetry.
-- Safe to run multiple times. RLS policies still restrict rows per user.
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
-- Functions are NOT granted wholesale; see migration_2026_12_security_fixes.sql.

-- Column-scoped self-service update: payout wallet + node settings only.
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (wallet_address) ON public.profiles TO authenticated;
-- Ensure the settings column exists before granting (safe if schema.sql already ran).
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS settings JSONB DEFAULT '{}'::jsonb;
GRANT UPDATE (settings) ON public.profiles TO authenticated;

-- Telemetry / stats / earnings are RPC-only: no direct client writes.
REVOKE INSERT, UPDATE, DELETE ON public.node_telemetry FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.daily_epoch_stats FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.referral_edges FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.referral_earnings FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.referrals FROM anon, authenticated;

-- Future tables: default to SELECT-only for the API roles (no silent write grants).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;