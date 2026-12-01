-- ==============================================================================
-- AETHERON PROTOCOL: REWARDS + HARDENING (2026-12-01, part 2)
-- Run AFTER migration_2026_12_security_fixes.sql. Safe to run more than once.
--
--  1. Pioneer Boost: the first 10,000 accounts (by signup order) earn 2x uptime
--     points until the end of Season 1 · Epoch 1 (2027-01-01 00:00 UTC).
--  2. Referral milestone: a referred account that reaches 100 hours of uptime
--     earns +5,000 once; its direct referrer earns +2,500.
--  3. Datacenter / hosting IP ranges earn nothing (server-side classification).
--  4. Server-wide heartbeat throttle (20s per node), independent of web instances.
--  5. One-time extension link codes (replace copying tokens to the clipboard).
--  6. prune_historical_epoch_stats no longer deletes earned history.
-- ==============================================================================

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS pioneer_number INT,
    ADD COLUMN IF NOT EXISTS referral_milestone_paid BOOLEAN NOT NULL DEFAULT FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS uq_profiles_pioneer_number
    ON public.profiles (pioneer_number) WHERE pioneer_number IS NOT NULL;

ALTER TABLE public.referral_earnings
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'commission';
DO $$ BEGIN
    ALTER TABLE public.referral_earnings
        ADD CONSTRAINT referral_earnings_kind_check CHECK (kind IN ('commission', 'milestone'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Backfill pioneer numbers for existing accounts, oldest first, up to 10,000.
WITH base AS (
    SELECT COALESCE(MAX(pioneer_number), 0) AS m FROM public.profiles
), ranked AS (
    SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn
      FROM public.profiles
     WHERE pioneer_number IS NULL
)
UPDATE public.profiles p
   SET pioneer_number = base.m + ranked.rn
  FROM ranked, base
 WHERE p.id = ranked.id
   AND base.m + ranked.rn <= 10000;

-- ---------------------------------------------------------------------------
-- 2. Datacenter / hosting IP ranges
--    Filled by scripts/update-datacenter-ranges.mjs (published cloud ranges).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.datacenter_ip_ranges (
    cidr       CIDR PRIMARY KEY,
    provider   TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_datacenter_ip_ranges_cidr
    ON public.datacenter_ip_ranges USING gist (cidr inet_ops);
ALTER TABLE public.datacenter_ip_ranges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.datacenter_ip_ranges FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._safe_inet(p TEXT)
RETURNS INET
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
    IF p IS NULL OR p = '' THEN
        RETURN NULL;
    END IF;
    RETURN p::inet;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. One-time extension link codes
--    The dashboard creates a short code; the extension redeems it once through
--    /api/extension/session, which mints a separate session for the extension.
--    Only a SHA-256 hash of the code is stored.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.extension_link_codes (
    code_hash  TEXT PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at    TIMESTAMPTZ
);
ALTER TABLE public.extension_link_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.extension_link_codes FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public._link_code_hash(p_code TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
    SELECT encode(sha256(convert_to(upper(regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;

-- Signed-in user: returns a new code such as AETH-7F3K9-2QX4M, valid 10 minutes.
CREATE OR REPLACE FUNCTION public.create_extension_link_code()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_raw  TEXT;
    v_code TEXT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;
    DELETE FROM public.extension_link_codes
     WHERE user_id = auth.uid() OR expires_at < now() - interval '1 day';
    v_raw := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    v_code := 'AETH-' || substr(v_raw, 1, 5) || '-' || substr(v_raw, 6, 5);
    INSERT INTO public.extension_link_codes (code_hash, user_id, expires_at)
    VALUES (public._link_code_hash(v_code), auth.uid(), now() + interval '10 minutes');
    RETURN v_code;
END;
$$;

-- Server only (service_role): marks the code used and returns its user, or NULL.
CREATE OR REPLACE FUNCTION public.consume_extension_link_code(p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID;
BEGIN
    UPDATE public.extension_link_codes
       SET used_at = now()
     WHERE code_hash = public._link_code_hash(p_code)
       AND used_at IS NULL
       AND expires_at > now()
    RETURNING user_id INTO v_user;
    RETURN v_user;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Signup trigger (previous version + pioneer slot assignment)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    gen_code  TEXT;
    v_now_utc TIMESTAMP := now() AT TIME ZONE 'UTC';
    v_epoch   INT;
BEGIN
    gen_code := 'AETH-' || UPPER(SUBSTRING(REPLACE(NEW.id::text, '-', '') FROM 1 FOR 12));
    v_epoch := GREATEST(1, (EXTRACT(YEAR FROM v_now_utc)::INT - 2026) * 12
                           + EXTRACT(MONTH FROM v_now_utc)::INT - 10);

    INSERT INTO public.profiles (id, email, referral_code, created_at, updated_at)
    VALUES (NEW.id, NEW.email, gen_code, NOW(), NOW())
    ON CONFLICT (id) DO NOTHING;

    -- Pioneer slots: the first 10,000 accounts get a pioneer number (2x uptime
    -- points during Season 1 · Epoch 1). The lock keeps numbers unique.
    PERFORM pg_advisory_xact_lock(hashtext('pioneer_slots'));
    UPDATE public.profiles
       SET pioneer_number = (SELECT COALESCE(MAX(pioneer_number), 0) + 1 FROM public.profiles)
     WHERE id = NEW.id
       AND pioneer_number IS NULL
       AND (SELECT COUNT(*) FROM public.profiles WHERE pioneer_number IS NOT NULL) < 10000;

    INSERT INTO public.daily_epoch_stats (user_id, epoch, day_number, date_label, is_live)
    VALUES (NEW.id, v_epoch, EXTRACT(DAY FROM v_now_utc)::INT, to_char(v_now_utc, 'Mon DD'), TRUE)
    ON CONFLICT (user_id, epoch, day_number) DO NOTHING;

    -- Never let a bad referral code block account creation.
    BEGIN
        PERFORM public._link_referral(NEW.id, NEW.raw_user_meta_data->>'referralCode');
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. record_node_heartbeat (previous version + throttle, datacenter check,
--    Pioneer Boost and referral milestone)
-- ---------------------------------------------------------------------------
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
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now_utc    TIMESTAMP := now() AT TIME ZONE 'UTC';
    v_today      DATE := (now() AT TIME ZONE 'UTC')::date;
    v_epoch      INT;
    v_day        INT;
    v_node_id    TEXT;
    v_row        public.node_telemetry%ROWTYPE;
    v_elapsed    INT := 0;
    v_added_mb   NUMERIC := 0;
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
    v_last_streak DATE;
    v_streak     INT := 0;
    v_streak_mult NUMERIC := 1.0;
    v_welcome    NUMERIC := 0;
    v_par        UUID;
    v_today_uptime_sec BIGINT := 0;
    v_ip         TEXT;
    v_ip_ahead   INT := 0;
    v_ip_limited BOOLEAN := FALSE;
    v_inet       INET;
    v_ip_type    TEXT := 'residential';
    v_pioneer_no INT;
    v_pioneer_mult NUMERIC := 1.0;
    v_milestone_paid BOOLEAN;
    v_milestone  NUMERIC := 0;
    v_ms_parent  UUID;
    v_all_uptime BIGINT := 0;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id is required';
    END IF;
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
        RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;

    -- Calendar-month epoch anchored to Nov 2026 (= epoch 1), in UTC.
    v_epoch := GREATEST(1, (EXTRACT(YEAR FROM v_now_utc)::INT - 2026) * 12
                           + EXTRACT(MONTH FROM v_now_utc)::INT - 10);
    v_day   := EXTRACT(DAY FROM v_now_utc)::INT;

    v_node_id  := COALESCE(NULLIF(p_node_id, ''), 'node-' || substr(p_user_id::text, 1, 8));
    v_quality  := LEAST(GREATEST(COALESCE(p_quality, 0), 0), 100);
    v_quality_factor := GREATEST(0.25, LEAST(1.0, COALESCE(p_quality, 50) / 100.0));
    v_ip       := NULLIF(p_ip_address, '');

    -- A node_id belongs to exactly one account.
    IF EXISTS (SELECT 1 FROM public.node_telemetry
                WHERE node_id = v_node_id AND user_id <> p_user_id) THEN
        RAISE EXCEPTION 'node_id is registered to another account' USING ERRCODE = '42501';
    END IF;

    SELECT current_streak, last_streak_date, pioneer_number, referral_milestone_paid
      INTO v_streak, v_last_streak, v_pioneer_no, v_milestone_paid
      FROM public.profiles WHERE id = p_user_id
       FOR UPDATE;
    v_streak := COALESCE(v_streak, 0);

    SELECT * INTO v_row FROM public.node_telemetry
      WHERE node_id = v_node_id AND user_id = p_user_id
      FOR UPDATE;

    -- Server-wide throttle (works across every web instance): heartbeats arrive
    -- every 60s, so one within 20s of the last for the same node and state
    -- (retries, duplicate tabs, scripted spam) changes nothing and writes nothing.
    IF FOUND AND v_row.last_ping > now() - interval '20 seconds'
       AND v_row.is_connected = p_is_connected THEN
        RETURN jsonb_build_object(
            'node_id', v_node_id,
            'uptime_seconds', v_row.uptime_seconds,
            'data_processed_mb', v_row.data_processed_mb,
            'uptime_points', v_row.uptime_points,
            'network_points', v_row.network_points,
            'total_points', v_row.total_points,
            'network_quality', v_row.network_quality,
            'is_connected', v_row.is_connected,
            'profile_total_points', (SELECT total_points FROM public.profiles WHERE id = p_user_id),
            'rank_name', (SELECT rank_name FROM public.profiles WHERE id = p_user_id),
            'epoch', v_epoch,
            'current_streak', v_streak,
            'streak_days', v_streak,
            'throttled', TRUE,
            'today_points', COALESCE((
                SELECT total_points FROM public.daily_epoch_stats
                 WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day
            ), 0)
        );
    END IF;

    IF v_row.node_id IS NOT NULL THEN
        v_prev_total := COALESCE(v_row.total_points, 0);
        -- Heartbeats arrive every 60s. A gap of up to 150s (one missed beat) is
        -- credited in full; anything longer means the node was asleep or offline,
        -- so that gap earns nothing and accrual restarts from this heartbeat.
        IF p_is_connected AND v_row.is_connected AND v_row.last_ping IS NOT NULL THEN
            v_elapsed := GREATEST(EXTRACT(EPOCH FROM (now() - v_row.last_ping))::INT, 0);
            IF v_elapsed > 150 THEN v_elapsed := 0; END IF;
        END IF;
    ELSE
        -- New device: max 3 devices per account that were active in the last 7 days.
        IF (SELECT count(*) FROM public.node_telemetry
             WHERE user_id = p_user_id AND last_ping > now() - interval '7 days') >= 3 THEN
            RAISE EXCEPTION 'device limit reached' USING ERRCODE = 'P0001';
        END IF;
    END IF;

    -- Per-IP limit: only the 3 longest-running online nodes on one IP (across all
    -- accounts) earn. Extra nodes still report in but accrue nothing.
    IF v_ip IS NOT NULL AND v_elapsed > 0 THEN
        SELECT count(*) INTO v_ip_ahead
          FROM public.node_telemetry t
         WHERE t.ip_address = v_ip
           AND t.node_id <> v_node_id
           AND t.is_connected
           AND t.last_ping > now() - interval '3 minutes'
           AND (t.created_at, t.node_id) < (COALESCE(v_row.created_at, now()), v_node_id);
        IF v_ip_ahead >= 3 THEN
            v_elapsed := 0;
            v_ip_limited := TRUE;
        END IF;
    END IF;

    -- Datacenter / hosting IPs (cloud servers, where most VPN exits and node farms
    -- run) are classified on the server and earn nothing. The client's p_ip_type
    -- is ignored. Ranges live in public.datacenter_ip_ranges
    -- (refresh with scripts/update-datacenter-ranges.mjs).
    v_inet := public._safe_inet(v_ip);
    IF v_inet IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.datacenter_ip_ranges WHERE cidr >>= v_inet
    ) THEN
        v_ip_type := 'datacenter';
        v_elapsed := 0;
    END IF;

    -- Data processed is derived on the server from verified uptime (average
    -- 1.6 MB/min at full quality). The client's p_added_mb is ignored: it is not
    -- a measurement and could be set to anything.
    v_added_mb := round((v_elapsed / 60.0) * 1.6 * v_quality_factor, 2);
    v_uptime := COALESCE(v_row.uptime_seconds, 0) + v_elapsed;
    v_data   := COALESCE(v_row.data_processed_mb, 0) + v_added_mb;

    -- Streak: today's uptime (all of this user's nodes) must reach 30 minutes.
    SELECT COALESCE(uptime_seconds, 0) INTO v_today_uptime_sec
      FROM public.daily_epoch_stats
     WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day;
    v_today_uptime_sec := COALESCE(v_today_uptime_sec, 0) + v_elapsed;

    IF v_today_uptime_sec >= 1800 THEN
        IF v_last_streak IS NULL OR v_last_streak < v_today - 1 THEN
            v_streak := 1;
            v_last_streak := v_today;
        ELSIF v_last_streak = v_today - 1 THEN
            v_streak := v_streak + 1;
            v_last_streak := v_today;
        END IF;
    END IF;

    -- Streak multiplier: ~+4.16%/day after day 1, capped at 1.25x (day 7).
    -- Must match /api/node/status `streak.multiplier`.
    v_streak_mult := ROUND(LEAST(1.25, 1.00 + (GREATEST(0, v_streak - 1) * 0.0416))::numeric, 2);

    -- Pioneer Boost: the first 10,000 accounts (profiles.pioneer_number) earn 2x
    -- uptime points until the end of Season 1 · Epoch 1 (2027-01-01 00:00 UTC).
    -- Data-measured, referral and bonus points are not boosted.
    v_pioneer_mult := CASE
        WHEN v_pioneer_no IS NOT NULL AND now() < TIMESTAMPTZ '2027-01-01 00:00:00+00' THEN 2.0
        ELSE 1.0 END;

    IF p_is_connected AND v_elapsed > 0 THEN
        v_up_delta := ROUND(((v_elapsed / 60.0) * 1.25 * v_quality_factor * v_streak_mult * v_pioneer_mult)::numeric, 4);
    ELSE
        v_up_delta := 0;
    END IF;
    v_net_delta := ROUND((v_added_mb * 1.5 * v_quality_factor)::numeric, 4);
    v_up_pts  := COALESCE(v_row.uptime_points, 0) + v_up_delta;
    v_net_pts := COALESCE(v_row.network_points, 0) + v_net_delta;

    v_total := round(v_up_pts + v_net_pts, 2);
    v_delta := GREATEST(0, v_total - v_prev_total);

    INSERT INTO public.node_telemetry (
        node_id, user_id, user_email, device_id, device_name, device_type, ip_address, ip_type,
        network_quality, is_connected, uptime_seconds, data_processed_mb,
        uptime_points, network_points, total_points, mining_rate_per_min, last_ping, updated_at
    ) VALUES (
        v_node_id, p_user_id, (SELECT email FROM public.profiles WHERE id = p_user_id), p_device_id, p_device_name, p_device_type,
        COALESCE(NULLIF(p_ip_address, ''), '127.0.0.1'), v_ip_type,
        v_quality, p_is_connected, v_elapsed, v_added_mb,
        v_up_delta, v_net_delta, v_delta,
        CASE WHEN p_is_connected THEN round(1.25 * v_quality_factor * v_streak_mult * v_pioneer_mult, 2) ELSE 0 END,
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
        updated_at        = now()
      WHERE node_telemetry.user_id = EXCLUDED.user_id;

    -- Today's daily_epoch_stats row (incremental). Uptime is summed in seconds;
    -- uptime_hours is derived from it so it never rounds away to 0.
    INSERT INTO public.daily_epoch_stats (
        user_id, epoch, day_number, date_label, uptime_seconds, uptime_hours, data_mb,
        uptime_points, bandwidth_points, referral_points, total_points, is_live, updated_at
    ) VALUES (
        p_user_id, v_epoch, v_day, to_char(v_now_utc, 'Mon DD'),
        v_elapsed, round(v_elapsed / 3600.0, 1), round(v_added_mb, 1),
        v_up_delta, v_net_delta, 0, v_delta, TRUE, now()
    )
    ON CONFLICT (user_id, epoch, day_number) DO UPDATE SET
        uptime_seconds   = daily_epoch_stats.uptime_seconds + EXCLUDED.uptime_seconds,
        uptime_hours     = round((daily_epoch_stats.uptime_seconds + EXCLUDED.uptime_seconds) / 3600.0, 1),
        data_mb          = daily_epoch_stats.data_mb + EXCLUDED.data_mb,
        uptime_points    = daily_epoch_stats.uptime_points + EXCLUDED.uptime_points,
        bandwidth_points = daily_epoch_stats.bandwidth_points + EXCLUDED.bandwidth_points,
        total_points     = daily_epoch_stats.total_points + EXCLUDED.total_points,
        is_live          = TRUE,
        updated_at       = now();
    PERFORM public._mark_today_live(p_user_id, v_epoch, v_day);

    -- 3-tier referral commission on the positive delta only.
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
            PERFORM public._credit_today(p_user_id, 1000);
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
                    PERFORM public._credit_today(v_par, 1000);
                END IF;
            END LOOP;
        END IF;
    END IF;

    -- Referral milestone: a referred account that reaches 100 hours of verified
    -- uptime (all its devices) earns +5,000 once, and its direct (tier-1)
    -- referrer +2,500. Both land in today's daily row.
    IF NOT COALESCE(v_milestone_paid, FALSE) THEN
        SELECT parent_id INTO v_ms_parent FROM public.referral_edges
         WHERE child_id = p_user_id AND tier = 1 AND parent_id <> p_user_id
         ORDER BY created_at LIMIT 1;
        IF v_ms_parent IS NOT NULL THEN
            SELECT COALESCE(SUM(uptime_seconds), 0) INTO v_all_uptime
              FROM public.node_telemetry WHERE user_id = p_user_id;
            IF v_all_uptime >= 360000 THEN
                UPDATE public.profiles SET referral_milestone_paid = TRUE
                 WHERE id = p_user_id AND referral_milestone_paid = FALSE;
                IF FOUND THEN
                    v_milestone := 5000;
                    PERFORM public._credit_today(p_user_id, 5000);
                    INSERT INTO public.referral_earnings (user_id, child_id, tier, points, kind)
                    VALUES (v_ms_parent, p_user_id, 1, 2500, 'milestone');
                    UPDATE public.profiles
                       SET total_points = COALESCE(total_points, 0) + 2500,
                           updated_at = now()
                     WHERE id = v_ms_parent;
                    PERFORM public._credit_today(v_ms_parent, 2500, TRUE);
                END IF;
            END IF;
        END IF;
    END IF;

    UPDATE public.profiles
       SET total_points = COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone,
           rank_name = CASE
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 5000000 THEN 'Titan'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 1000000 THEN 'Conqueror'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 500000  THEN 'Diamond'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 250000  THEN 'Platinum'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 100000  THEN 'Gold'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 25000   THEN 'Silver'
               WHEN COALESCE(total_points, 0) + v_delta + v_welcome + v_milestone >= 5000    THEN 'Bronze'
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
        'ip_limited', v_ip_limited,
        'ip_type', v_ip_type,
        'pioneer_multiplier', v_pioneer_mult,
        'milestone_awarded', v_milestone,
        'today_points', COALESCE((
            SELECT total_points FROM public.daily_epoch_stats
             WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day
        ), 0)
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Storage pruner: only removes EMPTY past rows (no points, no uptime), so
--    earned history is never deleted.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prune_historical_epoch_stats(p_days_to_keep INT DEFAULT 60)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_deleted BIGINT := 0;
    v_cutoff TIMESTAMPTZ := now() - (GREATEST(p_days_to_keep, 1) || ' days')::INTERVAL;
BEGIN
    DELETE FROM public.daily_epoch_stats
     WHERE created_at < v_cutoff
       AND is_live = FALSE
       AND COALESCE(total_points, 0) = 0
       AND COALESCE(uptime_seconds, 0) = 0;
    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    RETURN jsonb_build_object('success', true, 'cutoff_time', v_cutoff, 'rows_pruned', v_deleted);
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Privileges
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public._safe_inet(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._link_code_hash(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.consume_extension_link_code(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_extension_link_code() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_node_heartbeat(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, NUMERIC) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_extension_link_code() TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_extension_link_code(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_node_heartbeat(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.datacenter_ip_ranges TO service_role;
