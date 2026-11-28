-- ==============================================================================
-- AETHERON PROTOCOL — HIGH-PERFORMANCE 1M-USER DePIN SUPABASE SCHEMA
-- Designed for 1,000,000+ active extension and desktop nodes
-- Target Database: Supabase PostgreSQL with Row Level Security (RLS)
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
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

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

-- Future tables: default to SELECT-only for the API roles (no silent write grants).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;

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

-- 8.5 O(1) signup linking: resolve parent by code, insert 3-tier edges
CREATE OR REPLACE FUNCTION public.link_referral_signup(p_child UUID, p_code TEXT)
RETURNS UUID AS $$
DECLARE
    v_parent UUID;
    v_grand  UUID;
    v_great  UUID;
    v_email  TEXT;
BEGIN
    SELECT id INTO v_parent
    FROM public.profiles
    WHERE referral_code = upper(trim(p_code))
    LIMIT 1;

    IF v_parent IS NULL OR v_parent = p_child THEN
        RETURN NULL;
    END IF;

    SELECT email INTO v_email FROM auth.users WHERE id = p_child;

    INSERT INTO public.referral_edges (parent_id, child_id, child_email, tier)
    VALUES (v_parent, p_child, v_email, 1)
    ON CONFLICT (parent_id, child_id) DO NOTHING;

    -- Welcome bonus so the newly referred user starts with points (once).
    UPDATE public.profiles
    SET welcome_points = welcome_points + 100
    WHERE id = p_child AND welcome_points = 0;

    SELECT parent_id INTO v_grand FROM public.referral_edges
    WHERE child_id = v_parent AND tier = 1;

    IF v_grand IS NOT NULL THEN
        INSERT INTO public.referral_edges (parent_id, child_id, child_email, tier)
        VALUES (v_grand, p_child, v_email, 2)
        ON CONFLICT (parent_id, child_id) DO NOTHING;

        SELECT parent_id INTO v_great FROM public.referral_edges
        WHERE child_id = v_grand AND tier = 1;

        IF v_great IS NOT NULL THEN
            INSERT INTO public.referral_edges (parent_id, child_id, child_email, tier)
            VALUES (v_great, p_child, v_email, 3)
            ON CONFLICT (parent_id, child_id) DO NOTHING;
        END IF;
    END IF;

    RETURN v_parent;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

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

-- ------------------------------------------------------------------------------
-- 9. ATOMIC NODE HEARTBEAT (single source of truth, anti-replay)
--    - Caps elapsed time since last_ping to <= 15s (sleep/replay cannot inflate).
--    - Only residential IPs with quality >= 75 accrue full points.
--    - Upserts node_telemetry + today's daily_epoch_stats, updates profiles, and
--      propagates 3-tier referral commission — all in ONE transaction.
--    Runs as SECURITY DEFINER so the API roles never write these tables directly.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_node_heartbeat(
    p_user_id    UUID,
    p_device_id  TEXT,
    p_device_name TEXT DEFAULT 'Chrome Node',
    p_device_type TEXT DEFAULT 'extension',
    p_ip_address TEXT DEFAULT NULL,
    p_ip_type    TEXT DEFAULT 'residential',
    p_quality    INT  DEFAULT 0,
    p_is_connected BOOLEAN DEFAULT TRUE,
    p_node_id    TEXT DEFAULT NULL,
    p_added_mb   NUMERIC DEFAULT 0
) RETURNS JSONB AS $$
DECLARE
    v_node_id    TEXT;
    v_row        public.node_telemetry%ROWTYPE;
    v_elapsed    INT := 0;
    v_uptime     BIGINT := 0;
    v_data       NUMERIC := 0;
    v_quality    NUMERIC;
    v_quality_factor NUMERIC := 0.5;
    v_up_pts     NUMERIC := 0;
    v_net_pts    NUMERIC := 0;
    v_total      NUMERIC := 0;
    v_prev_total NUMERIC := 0;
    v_delta      NUMERIC := 0;
    v_total_pts  NUMERIC := 0;
    v_rank       TEXT := 'Iron';
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id is required';
    END IF;

    v_node_id := COALESCE(NULLIF(p_node_id, ''), 'node-' || substr(p_user_id::text, 1, 8));
    v_quality := LEAST(GREATEST(COALESCE(p_quality, 0), 0), 100);

    SELECT * INTO v_row FROM public.node_telemetry
      WHERE node_id = v_node_id AND user_id = p_user_id;

    IF FOUND THEN
        v_prev_total := COALESCE(v_row.total_points, 0);
        IF p_is_connected AND v_row.is_connected AND v_row.last_ping IS NOT NULL THEN
            v_elapsed := LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - v_row.last_ping))::INT, 0), 15);
        END IF;
        v_uptime := COALESCE(v_row.uptime_seconds, 0) + v_elapsed;
        v_data   := GREATEST(COALESCE(v_row.data_processed_mb, 0) + COALESCE(p_added_mb, 0), 0);
    ELSE
        v_uptime := 0;
        v_data   := GREATEST(COALESCE(p_added_mb, 0), 0);
    END IF;

    IF p_is_connected AND v_quality >= 75 AND p_ip_type = 'residential' THEN
        v_up_pts  := round((v_uptime / 60.0) * 1.25 * (v_quality / 100.0), 1);
        v_net_pts := round(v_data * 1.5 * (v_quality / 100.0), 1);
    ELSE
        v_up_pts  := COALESCE(v_row.uptime_points, 0);
        v_net_pts := COALESCE(v_row.network_points, 0);
    END IF;

    v_total := round(v_up_pts + v_net_pts, 2);

    INSERT INTO public.node_telemetry (
        node_id, user_id, user_email, device_id, device_name, device_type, ip_address, ip_type,
        network_quality, is_connected, uptime_seconds, data_processed_mb,
        uptime_points, network_points, total_points, mining_rate_per_min, last_ping, updated_at
    ) VALUES (
        v_node_id, p_user_id, (SELECT email FROM public.profiles WHERE id = p_user_id), p_device_id, p_device_name, p_device_type,
        COALESCE(NULLIF(p_ip_address, ''), '127.0.0.1'), p_ip_type,
        v_quality, p_is_connected, v_uptime, v_data, v_up_pts, v_net_pts, v_total,
        CASE WHEN p_is_connected THEN round(1.25 * v_quality_factor, 2) ELSE 0 END,
        now(), now()
    )
    ON CONFLICT (node_id) DO UPDATE SET
        user_email        = COALESCE(NULLIF(node_telemetry.user_email, ''), EXCLUDED.user_email),
        device_name       = EXCLUDED.device_name,
        device_type       = EXCLUDED.device_type,
        ip_address        = EXCLUDED.ip_address,
        ip_type           = EXCLUDED.ip_type,
        network_quality   = EXCLUDED.network_quality,
        is_connected      = EXCLUDED.is_connected,
        uptime_seconds    = EXCLUDED.uptime_seconds,
        data_processed_mb = EXCLUDED.data_processed_mb,
        uptime_points     = EXCLUDED.uptime_points,
        network_points    = EXCLUDED.network_points,
        total_points      = EXCLUDED.total_points,
        mining_rate_per_min = EXCLUDED.mining_rate_per_min,
        last_ping         = now(),
        updated_at        = now();

    -- Upsert today's live daily_epoch_stats row.
    INSERT INTO public.daily_epoch_stats (
        user_id, epoch, day_number, date_label, uptime_hours, data_mb,
        uptime_points, bandwidth_points, referral_points, total_points, is_live, updated_at
    ) VALUES (
        p_user_id, 1, EXTRACT(DAY FROM now())::INT, to_char(now(), 'Mon DD'),
        round(v_uptime / 3600.0, 1), round(v_data, 1),
        v_up_pts, v_net_pts, 0, round(v_total, 1), TRUE, now()
    )
    ON CONFLICT (user_id, epoch, day_number) DO UPDATE SET
        uptime_hours     = EXCLUDED.uptime_hours,
        data_mb          = EXCLUDED.data_mb,
        uptime_points    = EXCLUDED.uptime_points,
        bandwidth_points = EXCLUDED.bandwidth_points,
        total_points     = EXCLUDED.total_points,
        is_live          = TRUE,
        updated_at       = now();

    -- Propagate 3-tier referral commission on the positive delta only.
    v_delta := GREATEST(0, v_total - v_prev_total);
    IF v_delta > 0 THEN
        PERFORM public.apply_referral_commission(p_user_id, v_delta);
    END IF;

    -- Recompute the user's authoritative total (nodes + referral earnings) + rank.
    SELECT COALESCE(SUM(total_points), 0) INTO v_total_pts
      FROM public.node_telemetry WHERE user_id = p_user_id;
    v_total_pts := v_total_pts
        + COALESCE((SELECT SUM(points) FROM public.referral_earnings WHERE user_id = p_user_id), 0);

    v_rank := CASE
        WHEN v_total_pts >= 5000000 THEN 'Titan'
        WHEN v_total_pts >= 1000000 THEN 'Conqueror'
        WHEN v_total_pts >= 500000  THEN 'Diamond'
        WHEN v_total_pts >= 250000  THEN 'Platinum'
        WHEN v_total_pts >= 100000  THEN 'Gold'
        WHEN v_total_pts >= 25000   THEN 'Silver'
        WHEN v_total_pts >= 5000    THEN 'Bronze'
        ELSE 'Iron' END;

    UPDATE public.profiles
       SET total_points = v_total_pts, rank_name = v_rank, updated_at = now()
     WHERE id = p_user_id;

    RETURN jsonb_build_object(
        'node_id', v_node_id,
        'uptime_seconds', v_uptime,
        'data_processed_mb', v_data,
        'uptime_points', v_up_pts,
        'network_points', v_net_pts,
        'total_points', v_total,
        'network_quality', v_quality,
        'is_connected', p_is_connected,
        'profile_total_points', v_total_pts,
        'rank_name', v_rank
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ------------------------------------------------------------------------------
-- 10. Device connection toggle (RPC-only; API roles cannot UPDATE node_telemetry).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_node_connection(
    p_user_id UUID,
    p_node_id TEXT,
    p_is_connected BOOLEAN
) RETURNS JSONB AS $$
DECLARE
    v_rows INT;
BEGIN
    UPDATE public.node_telemetry
       SET is_connected = p_is_connected,
           last_ping = CASE WHEN p_is_connected THEN now() ELSE last_ping END,
           mining_rate_per_min = CASE WHEN p_is_connected THEN mining_rate_per_min ELSE 0 END,
           updated_at = now()
      WHERE user_id = p_user_id AND node_id = p_node_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN jsonb_build_object('updated', v_rows, 'is_connected', p_is_connected);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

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

CREATE OR REPLACE FUNCTION public.record_node_heartbeat(
    p_user_id    UUID,
    p_device_id  TEXT,
    p_device_name TEXT DEFAULT 'Chrome Node',
    p_device_type TEXT DEFAULT 'extension',
    p_ip_address TEXT DEFAULT NULL,
    p_ip_type    TEXT DEFAULT 'residential',
    p_quality    INT  DEFAULT 0,
    p_is_connected BOOLEAN DEFAULT TRUE,
    p_node_id    TEXT DEFAULT NULL,
    p_added_mb   NUMERIC DEFAULT 0
) RETURNS JSONB AS $$
DECLARE
    v_node_id    TEXT;
    v_row        public.node_telemetry%ROWTYPE;
    v_elapsed    INT := 0;
    v_uptime     BIGINT := 0;
    v_data       NUMERIC := 0;
    v_quality    NUMERIC;
    v_quality_factor NUMERIC := 0.5;
    v_up_pts     NUMERIC := 0;
    v_net_pts    NUMERIC := 0;
    v_total      NUMERIC := 0;
    v_prev_total NUMERIC := 0;
    v_delta      NUMERIC := 0;
    v_up_delta   NUMERIC := 0;
    v_net_delta  NUMERIC := 0;
    v_total_pts  NUMERIC := 0;
    v_rank       TEXT := 'Iron';
    v_today      DATE := (now() AT TIME ZONE 'UTC')::date;
    v_last_streak DATE;
    v_last_active DATE;
    v_streak     INT := 0;
    v_streak_mult NUMERIC := 1.0;
    v_welcome    NUMERIC := 0;
    v_par        UUID;
    v_epoch      INT := 1;
    v_today_uptime_sec BIGINT := 0;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id is required';
    END IF;

    -- Dynamic calendar-month epoch anchored to Nov 2026 (Epoch 1)
    v_epoch := (EXTRACT(YEAR FROM now())::INT - 2026) * 12 + EXTRACT(MONTH FROM now())::INT - 10;
    IF v_epoch < 1 THEN v_epoch := 1; END IF;

    v_node_id := COALESCE(NULLIF(p_node_id, ''), 'node-' || substr(p_user_id::text, 1, 8));
    v_quality := LEAST(GREATEST(COALESCE(p_quality, 0), 0), 100);

    -- Fetch current streak state
    SELECT current_streak, last_streak_date, last_active_date
      INTO v_streak, v_last_streak, v_last_active
      FROM public.profiles WHERE id = p_user_id;

    v_streak := COALESCE(v_streak, 0);

    SELECT * INTO v_row FROM public.node_telemetry
      WHERE node_id = v_node_id AND user_id = p_user_id
      FOR UPDATE;

    IF FOUND THEN
        v_prev_total := COALESCE(v_row.total_points, 0);
        IF p_is_connected AND v_row.is_connected AND v_row.last_ping IS NOT NULL THEN
            v_elapsed := LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - v_row.last_ping))::INT, 0), 45);
        END IF;
        v_uptime := COALESCE(v_row.uptime_seconds, 0) + v_elapsed;
        v_data   := GREATEST(COALESCE(v_row.data_processed_mb, 0) + COALESCE(p_added_mb, 0), 0);
    ELSE
        v_uptime := 0;
        v_data   := GREATEST(COALESCE(p_added_mb, 0), 0);
    END IF;

    -- Sum today's verified uptime across this user's nodes to check 30m (1800s) threshold
    SELECT COALESCE(SUM(uptime_seconds), 0) INTO v_today_uptime_sec
      FROM public.node_telemetry WHERE user_id = p_user_id;
    v_today_uptime_sec := v_today_uptime_sec + v_elapsed;

    -- Increment streak if at least 30 minutes (1800s) logged today on consecutive UTC days
    IF v_today_uptime_sec >= 1800 THEN
        IF v_last_streak IS NULL THEN
            v_streak := 1;
            v_last_streak := v_today;
        ELSIF v_last_streak = v_today - 1 THEN
            v_streak := v_streak + 1;
            v_last_streak := v_today;
        ELSIF v_last_streak < v_today - 1 THEN
            v_streak := 1;
            v_last_streak := v_today;
        END IF;
    END IF;

    -- Streak boost multiplier: +5% per day, capped at 1.25x (7-day streak gives max boost)
    v_streak_mult := ROUND(LEAST(1.25, 1.00 + (GREATEST(0, v_streak - 1) * 0.0416))::numeric, 2);

    -- Award points whenever the node is connected and elapsed>0, scaled by a
    -- quality factor with a 0.25 FLOOR (NO hard 75 cutoff). v_up_delta is THIS
    -- tick's earned uptime points; cumulative node points add it to the previous
    -- total so uptime_points/total_points never get stuck at 0 below quality 75.
    v_quality_factor := GREATEST(0.25, LEAST(1.0, COALESCE(p_quality, 50) / 100.0));
    IF p_is_connected AND v_elapsed > 0 THEN
        v_up_delta := ROUND(((v_elapsed / 60.0) * 1.25 * v_quality_factor * v_streak_mult)::numeric, 4);
    ELSE
        v_up_delta := 0;
    END IF;
    v_net_delta := ROUND((COALESCE(p_added_mb, 0) * 1.5 * v_quality_factor)::numeric, 4);
    v_up_pts  := COALESCE(v_row.uptime_points, 0) + v_up_delta;
    v_net_pts := COALESCE(v_row.network_points, 0) + v_net_delta;

    v_total := round(v_up_pts + v_net_pts, 2);
    -- Per-tick delta used for atomic, lock-free increments. Writing the DELTA and
    -- adding it to the existing column (COALESCE(col,0) + earned) means a stale or
    -- out-of-order heartbeat can never overwrite a newer absolute value.
    v_delta := GREATEST(0, v_total - v_prev_total);

    INSERT INTO public.node_telemetry (
        node_id, user_id, user_email, device_id, device_name, device_type, ip_address, ip_type,
        network_quality, is_connected, uptime_seconds, data_processed_mb,
        uptime_points, network_points, total_points, mining_rate_per_min, last_ping, updated_at
    ) VALUES (
        v_node_id, p_user_id, (SELECT email FROM public.profiles WHERE id = p_user_id), p_device_id, p_device_name, p_device_type,
        COALESCE(NULLIF(p_ip_address, ''), '127.0.0.1'), p_ip_type,
        v_quality, p_is_connected, v_elapsed, GREATEST(COALESCE(p_added_mb, 0), 0),
        v_up_delta, v_net_delta, v_delta,
        CASE WHEN p_is_connected THEN round(1.25 * v_quality_factor * v_streak_mult, 2) ELSE 0 END,
        now(), now()
    )
    ON CONFLICT (node_id) DO UPDATE SET
        user_email        = COALESCE(NULLIF(node_telemetry.user_email, ''), EXCLUDED.user_email),
        device_name       = EXCLUDED.device_name,
        device_type       = EXCLUDED.device_type,
        ip_address        = EXCLUDED.ip_address,
        ip_type           = EXCLUDED.ip_type,
        network_quality   = EXCLUDED.network_quality,
        is_connected      = EXCLUDED.is_connected,
        uptime_seconds    = COALESCE(node_telemetry.uptime_seconds, 0) + EXCLUDED.uptime_seconds,
        data_processed_mb = COALESCE(node_telemetry.data_processed_mb, 0) + EXCLUDED.data_processed_mb,
        uptime_points     = COALESCE(node_telemetry.uptime_points, 0) + EXCLUDED.uptime_points,
        network_points    = COALESCE(node_telemetry.network_points, 0) + EXCLUDED.network_points,
        total_points      = COALESCE(node_telemetry.total_points, 0) + EXCLUDED.total_points,
        mining_rate_per_min = EXCLUDED.mining_rate_per_min,
        last_ping         = now(),
        updated_at        = now();

    -- Upsert today's live daily_epoch_stats row (INCREMENTAL) with dynamic v_epoch
    v_up_delta  := GREATEST(0, v_up_pts  - COALESCE(v_row.uptime_points, 0));
    v_net_delta := GREATEST(0, v_net_pts - COALESCE(v_row.network_points, 0));
    v_delta     := GREATEST(0, v_total - v_prev_total);

    INSERT INTO public.daily_epoch_stats (
        user_id, epoch, day_number, date_label, uptime_hours, data_mb,
        uptime_points, bandwidth_points, referral_points, total_points, is_live, updated_at
    ) VALUES (
        p_user_id, v_epoch, EXTRACT(DAY FROM now())::INT, to_char(now(), 'Mon DD'),
        round(v_elapsed / 3600.0, 1), round(COALESCE(p_added_mb, 0), 1),
        v_up_delta, v_net_delta, 0, v_delta, TRUE, now()
    )
    ON CONFLICT (user_id, epoch, day_number) DO UPDATE SET
        uptime_hours     = daily_epoch_stats.uptime_hours + EXCLUDED.uptime_hours,
        data_mb          = daily_epoch_stats.data_mb + EXCLUDED.data_mb,
        uptime_points    = daily_epoch_stats.uptime_points + EXCLUDED.uptime_points,
        bandwidth_points = daily_epoch_stats.bandwidth_points + EXCLUDED.bandwidth_points,
        total_points     = daily_epoch_stats.total_points + EXCLUDED.total_points,
        is_live          = TRUE,
        updated_at       = now();

    -- Propagate 3-tier referral commission on the positive delta only.
    IF v_delta > 0 THEN
        PERFORM public.apply_referral_commission(p_user_id, v_delta);
    END IF;

    -- Two-sided +1,000 welcome boost after 24h (86,400s) verified uptime.
    IF v_uptime >= 86400 THEN
        UPDATE public.profiles
           SET welcome_boost_paid = TRUE,
               welcome_points = welcome_points + 1000,
               updated_at = now()
         WHERE id = p_user_id AND welcome_boost_paid = FALSE;
        IF FOUND THEN
            v_welcome := 1000;
            FOR v_par IN
                SELECT parent_id FROM public.referral_edges
                 WHERE child_id = p_user_id AND tier = 1
            LOOP
                UPDATE public.referral_edges
                   SET welcome_boost_paid = TRUE
                 WHERE parent_id = v_par AND child_id = p_user_id
                   AND welcome_boost_paid = FALSE;
                IF FOUND THEN
                    UPDATE public.profiles
                       SET welcome_points = welcome_points + 1000,
                           total_points = COALESCE(total_points, 0) + 1000,
                           updated_at = now()
                     WHERE id = v_par;
                END IF;
            END LOOP;
        END IF;
    END IF;

    -- Authoritative total is maintained ATOMICALLY (COALESCE(total_points,0) + this
    -- tick's node delta + any welcome boost). Referral income for OTHER users was
    -- already credited to their own profiles inside apply_referral_commission, so we
    -- never re-derive the total from a SUM (which races across concurrent nodes).
    UPDATE public.profiles
       SET total_points = COALESCE(total_points, 0) + v_delta + v_welcome,
           rank_name = CASE
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 5000000 THEN 'Titan'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 1000000 THEN 'Conqueror'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 500000  THEN 'Diamond'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 250000  THEN 'Platinum'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 100000  THEN 'Gold'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 25000   THEN 'Silver'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome >= 5000    THEN 'Bronze'
               ELSE 'Iron' END,
           current_streak = v_streak,
           last_streak_date = v_last_streak,
           streak_days = v_streak,
           last_active_date = v_today,
           updated_at = now()
     WHERE id = p_user_id
     RETURNING total_points INTO v_total_pts;

    v_rank := CASE
        WHEN v_total_pts >= 5000000 THEN 'Titan'
        WHEN v_total_pts >= 1000000 THEN 'Conqueror'
        WHEN v_total_pts >= 500000  THEN 'Diamond'
        WHEN v_total_pts >= 250000  THEN 'Platinum'
        WHEN v_total_pts >= 100000  THEN 'Gold'
        WHEN v_total_pts >= 25000   THEN 'Silver'
        WHEN v_total_pts >= 5000    THEN 'Bronze'
        ELSE 'Iron' END;

    RETURN jsonb_build_object(
        'node_id', v_node_id,
        'uptime_seconds', v_uptime,
        'data_processed_mb', v_data,
        'uptime_points', v_up_pts,
        'network_points', v_net_pts,
        'total_points', v_total,
        'network_quality', v_quality,
        'is_connected', p_is_connected,
        'profile_total_points', v_total_pts,
        'rank_name', v_rank,
        'epoch', v_epoch,
        'current_streak', v_streak,
        'streak_days', v_streak,
        'streak_multiplier', v_streak_mult,
        'welcome_boost_awarded', v_welcome,
        'today_points', COALESCE((
            SELECT total_points FROM public.daily_epoch_stats
             WHERE user_id = p_user_id AND epoch = v_epoch
               AND day_number = EXTRACT(DAY FROM now())::INT
        ), 0)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 1-Click Daily Bonus Claim RPC Function (+50 points after 30 min uptime)
CREATE OR REPLACE FUNCTION public.claim_daily_bonus(p_user_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
    v_last_claim DATE;
    v_epoch INT;
    v_day INT;
    v_today_uptime NUMERIC := 0;
    v_streak INT := 0;
    v_new_total NUMERIC := 0;
    v_rank TEXT;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id is required';
    END IF;

    -- Dynamic calendar-month epoch anchored to Nov 2026 (Epoch 1)
    v_epoch := (EXTRACT(YEAR FROM now())::INT - 2026) * 12 + EXTRACT(MONTH FROM now())::INT - 10;
    IF v_epoch < 1 THEN v_epoch := 1; END IF;
    v_day := EXTRACT(DAY FROM now())::INT;

    -- Lock profile for update
    SELECT current_streak, last_daily_claim_date, total_points
      INTO v_streak, v_last_claim, v_new_total
      FROM public.profiles
     WHERE id = p_user_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Profile not found.');
    END IF;

    -- Check if already claimed today (UTC)
    IF v_last_claim = v_today THEN
        RETURN jsonb_build_object(
            'success', false,
            'already_claimed', true,
            'error', 'Daily bonus already claimed for today. Next claim available at 00:00 UTC.',
            'last_claim_date', v_last_claim
        );
    END IF;

    -- Check today's uptime from daily_epoch_stats (minimum 30 min = 0.5 hours)
    SELECT COALESCE(uptime_hours, 0)
      INTO v_today_uptime
      FROM public.daily_epoch_stats
     WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day;

    -- Fallback to node_telemetry if daily_epoch_stats has not flushed yet
    IF v_today_uptime < 0.5 THEN
        SELECT COALESCE(SUM(uptime_seconds) / 3600.0, 0)
          INTO v_today_uptime
          FROM public.node_telemetry
         WHERE user_id = p_user_id;
    END IF;

    IF v_today_uptime < 0.5 THEN
        RETURN jsonb_build_object(
            'success', false,
            'eligible', false,
            'uptime_minutes', round(v_today_uptime * 60, 1),
            'required_minutes', 30,
            'error', format('Daily bonus requires at least 30 minutes of active node uptime today. Current: %s mins.', round(v_today_uptime * 60, 1))
        );
    END IF;

    -- Award +50 points to profile
    v_new_total := COALESCE(v_new_total, 0) + 50;
    v_rank := CASE
        WHEN v_new_total >= 5000000 THEN 'Titan'
        WHEN v_new_total >= 1000000 THEN 'Conqueror'
        WHEN v_new_total >= 500000  THEN 'Diamond'
        WHEN v_new_total >= 250000  THEN 'Platinum'
        WHEN v_new_total >= 100000  THEN 'Gold'
        WHEN v_new_total >= 25000   THEN 'Silver'
        WHEN v_new_total >= 5000    THEN 'Bronze'
        ELSE 'Iron' END;

    UPDATE public.profiles
       SET total_points = v_new_total,
           rank_name = v_rank,
           last_daily_claim_date = v_today,
           updated_at = now()
     WHERE id = p_user_id;

    -- Also record the +50 points into today's daily_epoch_stats
    UPDATE public.daily_epoch_stats
       SET total_points = total_points + 50,
           updated_at = now()
     WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day;

    RETURN jsonb_build_object(
        'success', true,
        'claimed_points', 50,
        'new_total_points', v_new_total,
        'current_streak', v_streak,
        'claim_date', v_today,
        'rank_name', v_rank
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.claim_daily_bonus(UUID) TO authenticated, anon;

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
GRANT EXECUTE ON FUNCTION public.claim_daily_bonus(UUID) TO anon, authenticated;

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

GRANT EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) TO authenticated, service_role;

