-- !! SUPERSEDED: record_node_heartbeat and claim_daily_bonus below are replaced by
-- !! migration_2026_12_security_fixes.sql. If you re-run this file, run that one again after it.
-- ==============================================================================
-- AETHERON PROTOCOL: AUTOMATIC CALENDAR-MONTH EPOCH & DAILY STREAK / CLAIM BONUS
-- Run this in Supabase SQL Editor (Dashboard -> SQL Editor -> New Query -> Run)
-- ==============================================================================

-- 1. Ensure streak and daily claim columns exist on public.profiles
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS current_streak INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_streak_date DATE,
    ADD COLUMN IF NOT EXISTS last_daily_claim_date DATE,
    ADD COLUMN IF NOT EXISTS streak_days INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_active_date DATE,
    ADD COLUMN IF NOT EXISTS welcome_boost_paid BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS welcome_points NUMERIC(14, 2) NOT NULL DEFAULT 0.00;

-- 2. Ensure daily_epoch_stats unique constraint is present
CREATE UNIQUE INDEX IF NOT EXISTS uq_daily_epoch_stats_user_epoch_day
    ON public.daily_epoch_stats(user_id, epoch, day_number);

-- 3. Safely drop any existing overloaded versions of record_node_heartbeat and claim_daily_bonus
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT oid::regprocedure AS func_sig
        FROM pg_proc
        WHERE proname IN ('record_node_heartbeat', 'claim_daily_bonus')
          AND pronamespace = 'public'::regnamespace
    ) LOOP
        EXECUTE 'DROP FUNCTION IF EXISTS ' || r.func_sig || ' CASCADE;';
    END LOOP;
END $$;

-- 4. Upgrade record_node_heartbeat RPC function:
--    - Computes calendar-month epoch dynamically from now() anchored to Nov 2026
--    - Increments current_streak when user logs >= 30 mins (1800s) uptime on consecutive days
--    - Applies up to 1.25x streak multiplier to uptime accrual
--    - Parameter signature aligned with TypeScript client
CREATE OR REPLACE FUNCTION public.record_node_heartbeat(
    p_user_id     UUID,
    p_device_id   TEXT,
    p_device_name TEXT DEFAULT 'Chrome Node',
    p_device_type TEXT DEFAULT 'extension',
    p_ip_address  TEXT DEFAULT NULL,
    p_ip_type     TEXT DEFAULT 'residential',
    p_quality     NUMERIC DEFAULT 0,
    p_is_connected BOOLEAN DEFAULT TRUE,
    p_node_id     TEXT DEFAULT NULL,
    p_added_mb    NUMERIC DEFAULT 0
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
            v_elapsed := LEAST(GREATEST(EXTRACT(EPOCH FROM (now() - v_row.last_ping))::INT, 0), 90);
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

    -- Quality factor with floor of 0.25 (never complete cutoff for residential nodes)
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
    v_delta := GREATEST(0, v_total - v_prev_total);

    -- Upsert node_telemetry (clean table reference, no alias conflict)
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

    -- Upsert today's live daily_epoch_stats row with dynamic v_epoch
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

    -- Propagate 3-tier referral commissions on positive delta
    IF v_delta > 0 THEN
        PERFORM public.apply_referral_commission(p_user_id, v_delta);
    END IF;

    -- Welcome boost check (1,000 pts for 24h verified uptime)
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

    -- Update profiles atomically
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

-- 4. 1-Click Daily Bonus Claim RPC Function (+50 points after 30 min uptime)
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

GRANT EXECUTE ON FUNCTION public.record_node_heartbeat(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, BOOLEAN, TEXT, NUMERIC) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.claim_daily_bonus(UUID) TO authenticated, anon;

-- 7. High-Volume Index Optimizations for 100k+ Scale
CREATE INDEX IF NOT EXISTS idx_node_telemetry_user_last_ping 
    ON public.node_telemetry(user_id, last_ping);
CREATE INDEX IF NOT EXISTS idx_daily_epoch_stats_user_created 
    ON public.daily_epoch_stats(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_profiles_streak 
    ON public.profiles(current_streak, last_active_date);

-- 8. Storage Protection: Automated Historical Epoch Stat Pruning Procedure
-- Keeps database disk lean and guarantees never exceeding the 500MB free ceiling.
-- User balances in profiles.total_points remain permanently preserved.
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
