-- ==============================================================================
-- AETHERON PROTOCOL — HIGH-PERFORMANCE 1M-USER DePIN SUPABASE SCHEMA
-- Designed for 1,000,000+ active extension and desktop nodes
-- Target Database: Supabase PostgreSQL with Row Level Security (RLS)
-- Setup order: schema.sql, then migration_2026_12_security_fixes.sql.
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 0. ROLE PRIVILEGES (locked down for production tokenomics safety)
-- The anon/authenticated API roles get SELECT only. ALL point/telemetry mutations
-- happen exclusively through SECURITY DEFINER RPCs (record_node_heartbeat,
-- apply_referral_commission, link_referral_signup) or the signup trigger, which run
-- as the table owner and bypass these grants. The only direct client write allowed
-- is the payout wallet on the user's own profile row (column-level UPDATE).
-- Without the SELECT grants, PostgREST returns 42501 and the app falls back to empty.
-- ------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
-- Functions are NOT granted wholesale: each RPC is granted explicitly in
-- migration_2026_12_security_fixes.sql.

-- Per-table write revokes are at the END of this file (the tables must exist first).

-- Future tables: default to SELECT-only for the API roles (no silent write grants).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 1. PROFILES & USER REPUTATION (1M scale)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    referral_code TEXT UNIQUE NOT NULL,
    referred_by TEXT,
    tier1_count INT DEFAULT 0,
    tier2_count INT DEFAULT 0,
    tier3_count INT DEFAULT 0,
    total_points NUMERIC(14, 2) DEFAULT 0.00,
    rank_name TEXT DEFAULT 'Iron',
    wallet_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for referral code lookups during signup
CREATE INDEX IF NOT EXISTS idx_profiles_refcode ON public.profiles(referral_code);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);

-- ------------------------------------------------------------------------------
-- 2. NODE TELEMETRY & MULTI-DEVICE FLEET (Optimized for 1M concurrent nodes)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.node_telemetry (
    node_id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    user_email TEXT,
    device_id TEXT NOT NULL,
    device_name TEXT DEFAULT 'Primary Workstation',
    device_type TEXT DEFAULT 'extension' CHECK (device_type IN ('extension', 'desktop', 'mobile')),
    ip_address TEXT DEFAULT '127.0.0.1',
    ip_type TEXT DEFAULT 'residential' CHECK (ip_type IN ('residential', 'datacenter', 'vpn')),
    network_quality NUMERIC(5, 2) DEFAULT 95.00,
    is_connected BOOLEAN DEFAULT FALSE,
    uptime_seconds BIGINT DEFAULT 0,
    data_processed_mb NUMERIC(12, 2) DEFAULT 0.00,
    uptime_points NUMERIC(14, 2) DEFAULT 0.00,
    network_points NUMERIC(14, 2) DEFAULT 0.00,
    total_points NUMERIC(14, 2) DEFAULT 0.00,
    mining_rate_per_min NUMERIC(6, 2) DEFAULT 1.19,
    last_ping TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- High-performance composite indexes for 1M-scale fleet queries:
-- 1. Fast fleet query per user
CREATE INDEX IF NOT EXISTS idx_nodes_user_id ON public.node_telemetry(user_id);
-- 2. Partial index for active online nodes only (reduces index size by 90%)
CREATE INDEX IF NOT EXISTS idx_nodes_online ON public.node_telemetry(user_id, is_connected) WHERE is_connected = TRUE;
-- 3. Fast offline-detector sweep index
CREATE INDEX IF NOT EXISTS idx_nodes_last_ping ON public.node_telemetry(last_ping);

-- ------------------------------------------------------------------------------
-- 3. 3-TIER RECURSIVE REFERRAL NETWORK
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referrals (
    id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    tier SMALLINT DEFAULT 1 CHECK (tier IN (1, 2, 3)),
    parent_id TEXT,
    parent_email TEXT,
    uptime_hours NUMERIC(10, 2) DEFAULT 0.00,
    points_generated NUMERIC(14, 2) DEFAULT 0.00,
    points_contributed NUMERIC(14, 2) DEFAULT 0.00,
    status TEXT DEFAULT 'Active' CHECK (status IN ('Active', 'Idle')),
    milestone_reached BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referrals_user_tier ON public.referrals(user_id, tier);
CREATE INDEX IF NOT EXISTS idx_referrals_parent ON public.referrals(parent_id);

-- ------------------------------------------------------------------------------
-- 4. DAILY EPOCH 1 HARVEST STATISTICS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_epoch_stats (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    epoch INT DEFAULT 1,
    day_number INT NOT NULL CHECK (day_number BETWEEN 1 AND 31),
    date_label TEXT NOT NULL,
    uptime_hours NUMERIC(6, 1) DEFAULT 0.0,
    data_mb NUMERIC(10, 1) DEFAULT 0.0,
    uptime_points NUMERIC(12, 1) DEFAULT 0.0,
    bandwidth_points NUMERIC(12, 1) DEFAULT 0.0,
    referral_points NUMERIC(12, 1) DEFAULT 0.0,
    total_points NUMERIC(12, 1) DEFAULT 0.0,
    is_live BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, epoch, day_number)
);

CREATE INDEX IF NOT EXISTS idx_daily_stats_user_epoch ON public.daily_epoch_stats(user_id, epoch);

-- ------------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- Ensures user data isolation and strict access control
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.node_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_epoch_stats ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can read and update their own profile
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles
    FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
    FOR UPDATE USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles
    FOR INSERT WITH CHECK (auth.uid() = id);

-- Node Telemetry: Users can read and modify only their own nodes
DROP POLICY IF EXISTS "Users can view own nodes" ON public.node_telemetry;
CREATE POLICY "Users can view own nodes" ON public.node_telemetry
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can upsert own nodes" ON public.node_telemetry;
CREATE POLICY "Users can upsert own nodes" ON public.node_telemetry
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Referrals: Users can view and manage only their own referral network
DROP POLICY IF EXISTS "Users can view own referrals" ON public.referrals;
CREATE POLICY "Users can view own referrals" ON public.referrals
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own referrals" ON public.referrals;
CREATE POLICY "Users can manage own referrals" ON public.referrals
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Daily Epoch Stats: Users can view their daily harvest
DROP POLICY IF EXISTS "Users can view own epoch stats" ON public.daily_epoch_stats;
CREATE POLICY "Users can view own epoch stats" ON public.daily_epoch_stats
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can upsert own epoch stats" ON public.daily_epoch_stats;
CREATE POLICY "Users can upsert own epoch stats" ON public.daily_epoch_stats
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 6. AUTOMATIC TRIGGER FOR AUTO-CREATING USER PROFILE ON AUTH SIGNUP
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    gen_code TEXT;
BEGIN
    gen_code := 'AETH-' || UPPER(SUBSTRING(REPLACE(NEW.id::text, '-', '') FROM 1 FOR 12));
    
    INSERT INTO public.profiles (id, email, referral_code, created_at, updated_at)
    VALUES (NEW.id, NEW.email, gen_code, NOW(), NOW())
    ON CONFLICT (id) DO NOTHING;

    -- Initialize a single live day row for the current month/day (no static seed data)
    INSERT INTO public.daily_epoch_stats (user_id, epoch, day_number, date_label, is_live)
    VALUES (
        NEW.id,
        1,
        EXTRACT(DAY FROM NOW())::INT,
        TO_CHAR(NOW(), 'Mon DD'),
        TRUE
    )
    ON CONFLICT (user_id, epoch, day_number) DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger execution on auth.users insert
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 7. STORED PROCEDURE: SWEEP OFFLINE NODES (Can be run on cron every 30s)
-- Marks inactive nodes as offline if no ping received for > 30 seconds
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sweep_offline_nodes()
RETURNS VOID AS $$
BEGIN
    UPDATE public.node_telemetry
    SET is_connected = FALSE,
        mining_rate_per_min = 0.00,
        updated_at = NOW()
    WHERE is_connected = TRUE
      AND last_ping < NOW() - INTERVAL '30 seconds';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 8. SCALABLE 3-TIER REFERRAL SYSTEM (million-user ready)
--    - O(1) referral-code lookup (indexed)
--    - Referral edges stored relationally (no in-memory scans)
--    - Commission propagated by a set-based SQL function (depth = 3)
-- ------------------------------------------------------------------------------

-- 8.1 Referral code on profiles (unique, indexed for O(1) resolution)
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS referral_code TEXT;

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS welcome_points INT NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_referral_code
    ON public.profiles (referral_code)
    WHERE referral_code IS NOT NULL;

-- 8.2 Referral lineage edges (parent -> child at a given tier)
CREATE TABLE IF NOT EXISTS public.referral_edges (
    parent_id  UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    child_id   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    child_email TEXT,
    tier       INT  NOT NULL CHECK (tier BETWEEN 1 AND 3),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (parent_id, child_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_edges_parent ON public.referral_edges (parent_id);
CREATE INDEX IF NOT EXISTS idx_referral_edges_child  ON public.referral_edges (child_id);

-- 8.3 Append-only commission ledger (auditable, aggregate-friendly)
CREATE TABLE IF NOT EXISTS public.referral_earnings (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    child_id   UUID NOT NULL,
    tier       INT  NOT NULL CHECK (tier BETWEEN 1 AND 3),
    points     NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_referral_earnings_user ON public.referral_earnings (user_id);
CREATE INDEX IF NOT EXISTS idx_referral_earnings_child ON public.referral_earnings (child_id);

-- 8.4 RLS: users read only their own edges/earnings; writes happen via SECURITY DEFINER fns
ALTER TABLE public.referral_edges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read own edges (parent)" ON public.referral_edges;
CREATE POLICY "read own edges (parent)" ON public.referral_edges
    FOR SELECT USING (auth.uid() = parent_id);
DROP POLICY IF EXISTS "read own edges (child)" ON public.referral_edges;
CREATE POLICY "read own edges (child)" ON public.referral_edges
    FOR SELECT USING (auth.uid() = child_id);

ALTER TABLE public.referral_earnings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "read own earnings" ON public.referral_earnings;
CREATE POLICY "read own earnings" ON public.referral_earnings
    FOR SELECT USING (auth.uid() = user_id);

-- link_referral_signup (8.5) is defined in migration_2026_12_security_fixes.sql (run it after this file).

-- 8.6 Set-based 3-tier commission propagation (20% / 10% / 5%)
CREATE OR REPLACE FUNCTION public.apply_referral_commission(p_child UUID, p_points NUMERIC)
RETURNS VOID AS $$
DECLARE
    r RECORD;
    pct NUMERIC;
BEGIN
    IF p_points IS NULL OR p_points <= 0 THEN
        RETURN;
    END IF;

    FOR r IN
        WITH RECURSIVE chain AS (
            SELECT parent_id, 1 AS tier
            FROM public.referral_edges
            WHERE child_id = p_child
            UNION ALL
            SELECT e.parent_id, c.tier + 1
            FROM public.referral_edges e
            JOIN chain c ON e.child_id = c.parent_id
            WHERE c.tier < 3
        )
        SELECT parent_id, tier FROM chain
    LOOP
        pct := CASE r.tier WHEN 1 THEN 0.20 WHEN 2 THEN 0.10 ELSE 0.05 END;
        INSERT INTO public.referral_earnings (user_id, child_id, tier, points)
        VALUES (r.parent_id, p_child, r.tier, round(p_points * pct, 4));
        -- Atomically credit the parent's authoritative total (COALESCE + increment),
        -- so referral income is reflected immediately without a read-modify-write.
        UPDATE public.profiles
           SET total_points = COALESCE(total_points, 0) + round(p_points * pct, 4),
               updated_at = now()
         WHERE id = r.parent_id;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- record_node_heartbeat (section 9) / set_node_connection (section 10) is defined in migration_2026_12_security_fixes.sql (run it after this file).

-- ==============================================================================
-- 11. EPOCH 1 NETWORK-READINESS UPGRADES
--     - Streak tracking (profiles.streak_days / last_active_date) with a
--       connection-streak multiplier applied to uptime points.
--     - Two-sided +1,000 Aether Points welcome boost for a referred operator AND
--       their Tier-1 referrer, unlocked once after 24h (86,400s) of verified uptime.
--     - record_node_heartbeat is re-declared to fold in the streak multiplier, the
--       welcome boost, and welcome_points into the authoritative profile total.
-- ==============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS streak_days INT NOT NULL DEFAULT 0;
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS current_streak INT NOT NULL DEFAULT 0;
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS last_active_date DATE;
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS last_streak_date DATE;
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS last_daily_claim_date DATE;
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS welcome_boost_paid BOOLEAN NOT NULL DEFAULT FALSE;

-- Per-user node preferences (bandwidth cap, auto-sync toggle, etc.) persisted as
-- JSON so the settings page survives reloads and is shared across devices.
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS settings JSONB DEFAULT '{}'::jsonb;

-- Column-scoped self-service update for the settings JSON (applied here, after the
-- column exists, so re-running schema.sql never hits an ordering error).
GRANT UPDATE (settings) ON public.profiles TO authenticated;

-- Per-edge idempotency for the parent's side of the welcome boost.
ALTER TABLE public.referral_edges
    ADD COLUMN IF NOT EXISTS welcome_boost_paid BOOLEAN NOT NULL DEFAULT FALSE;

-- record_node_heartbeat / claim_daily_bonus is defined in migration_2026_12_security_fixes.sql (run it after this file).

-- ------------------------------------------------------------------------------
-- 12. AGGREGATE NETWORK STATS (SECURITY DEFINER; callable by anon for the public
--     landing ticker). Bypasses RLS to return fleet-wide counts only — no PII.
--     The /api/network/stats route caches this for 60s.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_network_stats()
RETURNS JSONB AS $$
DECLARE
    v_nodes   INT;
    v_online  INT;
    v_points  NUMERIC;
    v_operators INT;
BEGIN
    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE is_connected),
        COALESCE(SUM(total_points), 0),
        COUNT(DISTINCT user_id)
      INTO v_nodes, v_online, v_points, v_operators
      FROM public.node_telemetry;

    RETURN jsonb_build_object(
        'totalNodes', v_nodes,
        'onlineNodes', v_online,
        'operators', v_operators,
        'totalPoints', round(v_points),
        'updatedAt', EXTRACT(EPOCH FROM now())::BIGINT
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_network_stats() TO anon, authenticated;

-- High-Volume Scale Indexes
CREATE INDEX IF NOT EXISTS idx_node_telemetry_user_last_ping 
    ON public.node_telemetry(user_id, last_ping);
CREATE INDEX IF NOT EXISTS idx_daily_epoch_stats_user_created 
    ON public.daily_epoch_stats(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_profiles_streak 
    ON public.profiles(current_streak, last_active_date);

-- Storage Protection Pruner
CREATE OR REPLACE FUNCTION public.prune_historical_epoch_stats(p_days_to_keep INT DEFAULT 60)
RETURNS JSONB AS $$
DECLARE
    v_deleted BIGINT := 0;
    v_cutoff TIMESTAMPTZ := now() - (p_days_to_keep || ' days')::INTERVAL;
BEGIN
    DELETE FROM public.daily_epoch_stats
     WHERE created_at < v_cutoff
       AND is_live = FALSE;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;

    RETURN jsonb_build_object(
        'success', true,
        'cutoff_time', v_cutoff,
        'rows_pruned', v_deleted
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) TO service_role;

-- ------------------------------------------------------------------------------
-- API ROLE TABLE PRIVILEGES (kept last so every table already exists on a fresh run)
-- ------------------------------------------------------------------------------
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
-- Column-scoped self-service update: payout wallet only (settings grant is applied
-- in §11, after the settings column is created, to avoid ordering errors on re-run).
REVOKE INSERT, UPDATE, DELETE ON public.profiles FROM anon, authenticated;
GRANT UPDATE (wallet_address) ON public.profiles TO authenticated;

-- Telemetry / stats / earnings are RPC-only: no direct client writes.
REVOKE INSERT, UPDATE, DELETE ON public.node_telemetry FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.daily_epoch_stats FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.referral_edges FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.referral_earnings FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.referrals FROM anon, authenticated;
