-- ==============================================================================
-- AETHERON PROTOCOL: SECURITY + ACCRUAL FIXES (2026-12-01)
-- Run this in the Supabase SQL Editor AFTER schema.sql / migration_epoch_streak.sql.
-- Supersedes fix_heartbeat.sql (deleted). Safe to run more than once.
--
--  1. Every point-mutating RPC now checks auth.uid() against the user it acts on.
--     Internal helpers (apply_referral_commission, sweep, prune) are no longer
--     callable through the API at all.
--  2. record_node_heartbeat:
--     - epoch is computed from the UTC calendar month again (was hardcoded to 1)
--     - gaps up to 150s are credited (heartbeats arrive every 60s; was a 45s cap);
--       longer gaps (sleep/offline) earn nothing
--     - streak multiplier is applied to uptime points again
--     - data processed is derived from verified uptime; client p_added_mb is ignored
--     - max 3 devices per account active in the last 7 days; max 3 earning nodes per IP
--     - a node_id owned by another account can no longer be overwritten
--     - today's uptime is accumulated in seconds (daily_epoch_stats.uptime_seconds)
--       so it no longer rounds away to 0.0h on every tick
--  3. claim_daily_bonus requires 30 minutes of uptime TODAY (no lifetime fallback).
--  4. Referrals: commission pays each stored tier once (20/10/5); linking is once
--     per account, within 7 days of signup, never to self or own downline; email
--     sign-ups are linked by the signup trigger from metadata.
--  5. remove_node RPC; get_network_stats counts nodes pinged in the last 3 min.
--  6. Daily ledger: every credit (accrual, referral, welcome, daily bonus) is
--     written to today's UTC row; only today's row is is_live.
-- ==============================================================================

-- ---------------------------------------------------------------------------
-- 0. Per-day uptime in seconds (uptime_hours is kept as a derived display value)
-- ---------------------------------------------------------------------------
ALTER TABLE public.daily_epoch_stats
    ADD COLUMN IF NOT EXISTS uptime_seconds BIGINT NOT NULL DEFAULT 0;

UPDATE public.daily_epoch_stats
   SET uptime_seconds = round(uptime_hours * 3600)
 WHERE uptime_seconds = 0 AND COALESCE(uptime_hours, 0) > 0;

-- Point columns share one precision (4 decimals) so per-minute credits such as
-- a 20% commission of 1.09 (= 0.218) are stored exactly everywhere, and the sum
-- of a user's daily rows matches profiles.total_points instead of drifting.
ALTER TABLE public.profiles
    ALTER COLUMN total_points TYPE NUMERIC(18, 4);
ALTER TABLE public.node_telemetry
    ALTER COLUMN uptime_points  TYPE NUMERIC(18, 4),
    ALTER COLUMN network_points TYPE NUMERIC(18, 4),
    ALTER COLUMN total_points   TYPE NUMERIC(18, 4);
ALTER TABLE public.daily_epoch_stats
    ALTER COLUMN uptime_points    TYPE NUMERIC(18, 4),
    ALTER COLUMN bandwidth_points TYPE NUMERIC(18, 4),
    ALTER COLUMN referral_points  TYPE NUMERIC(18, 4),
    ALTER COLUMN total_points     TYPE NUMERIC(18, 4);

-- ---------------------------------------------------------------------------
-- 1. Drop every overload of the heartbeat / claim RPCs (older migrations left
--    INT and NUMERIC p_quality variants side by side).
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 1b. Daily ledger helpers. EVERY point credit (node accrual, referral
--     commission, welcome boosts, daily bonus) lands in the user's row for the
--     current UTC day, so the sum of a user's daily rows equals profiles.total_points
--     and the chart / "today" numbers include every kind of point.
--     Only today's row is is_live; older rows are switched off on each write.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._today_epoch_day(OUT o_epoch INT, OUT o_day INT, OUT o_label TEXT)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
    SELECT GREATEST(1, (EXTRACT(YEAR FROM t)::INT - 2026) * 12 + EXTRACT(MONTH FROM t)::INT - 10),
           EXTRACT(DAY FROM t)::INT,
           to_char(t, 'Mon DD')
      FROM (SELECT now() AT TIME ZONE 'UTC' AS t) s
$$;

CREATE OR REPLACE FUNCTION public._mark_today_live(p_user UUID, p_epoch INT, p_day INT)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    UPDATE public.daily_epoch_stats
       SET is_live = FALSE
     WHERE user_id = p_user AND is_live
       AND NOT (epoch = p_epoch AND day_number = p_day);
$$;

-- Adds p_points to the user's row for today (creating it if needed).
-- p_referral = TRUE also counts them in referral_points.
CREATE OR REPLACE FUNCTION public._credit_today(p_user UUID, p_points NUMERIC, p_referral BOOLEAN DEFAULT FALSE)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    d RECORD;
BEGIN
    IF p_user IS NULL OR COALESCE(p_points, 0) = 0 THEN
        RETURN;
    END IF;
    SELECT * INTO d FROM public._today_epoch_day();
    INSERT INTO public.daily_epoch_stats (
        user_id, epoch, day_number, date_label, referral_points, total_points, is_live, updated_at
    ) VALUES (
        p_user, d.o_epoch, d.o_day, d.o_label,
        CASE WHEN p_referral THEN p_points ELSE 0 END, p_points, TRUE, now()
    )
    ON CONFLICT (user_id, epoch, day_number) DO UPDATE SET
        referral_points = daily_epoch_stats.referral_points + EXCLUDED.referral_points,
        total_points    = daily_epoch_stats.total_points + EXCLUDED.total_points,
        is_live         = TRUE,
        updated_at      = now();
    PERFORM public._mark_today_live(p_user, d.o_epoch, d.o_day);
END;
$$;

-- One-time cleanup: nothing ever cleared is_live before, so every past day was
-- still flagged live. Only today's row may be live.
UPDATE public.daily_epoch_stats s
   SET is_live = FALSE
  FROM public._today_epoch_day() t
 WHERE s.is_live AND NOT (s.epoch = t.o_epoch AND s.day_number = t.o_day);

-- ---------------------------------------------------------------------------
-- 2. record_node_heartbeat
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

    SELECT current_streak, last_streak_date
      INTO v_streak, v_last_streak
      FROM public.profiles WHERE id = p_user_id
       FOR UPDATE;
    v_streak := COALESCE(v_streak, 0);

    SELECT * INTO v_row FROM public.node_telemetry
      WHERE node_id = v_node_id AND user_id = p_user_id
      FOR UPDATE;

    IF FOUND THEN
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

    IF p_is_connected AND v_elapsed > 0 THEN
        v_up_delta := ROUND(((v_elapsed / 60.0) * 1.25 * v_quality_factor * v_streak_mult)::numeric, 4);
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
        COALESCE(NULLIF(p_ip_address, ''), '127.0.0.1'), p_ip_type,
        v_quality, p_is_connected, v_elapsed, v_added_mb,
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
        'ip_limited', v_ip_limited,
        'today_points', COALESCE((
            SELECT total_points FROM public.daily_epoch_stats
             WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day
        ), 0)
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. claim_daily_bonus: +50 once per UTC day after 30 min of uptime TODAY
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_daily_bonus(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now_utc TIMESTAMP := now() AT TIME ZONE 'UTC';
    v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
    v_last_claim DATE;
    v_epoch INT;
    v_day INT;
    v_today_uptime_sec BIGINT := 0;
    v_streak INT := 0;
    v_new_total NUMERIC := 0;
    v_rank TEXT;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id is required';
    END IF;
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
        RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;

    v_epoch := GREATEST(1, (EXTRACT(YEAR FROM v_now_utc)::INT - 2026) * 12
                           + EXTRACT(MONTH FROM v_now_utc)::INT - 10);
    v_day := EXTRACT(DAY FROM v_now_utc)::INT;

    -- Row lock serialises concurrent claims for the same user.
    SELECT current_streak, last_daily_claim_date, total_points
      INTO v_streak, v_last_claim, v_new_total
      FROM public.profiles
     WHERE id = p_user_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Profile not found.');
    END IF;

    IF v_last_claim = v_today THEN
        RETURN jsonb_build_object(
            'success', false,
            'already_claimed', true,
            'error', 'Daily bonus already claimed for today. Next claim available at 00:00 UTC.',
            'last_claim_date', v_last_claim
        );
    END IF;

    SELECT COALESCE(uptime_seconds, 0)
      INTO v_today_uptime_sec
      FROM public.daily_epoch_stats
     WHERE user_id = p_user_id AND epoch = v_epoch AND day_number = v_day;
    v_today_uptime_sec := COALESCE(v_today_uptime_sec, 0);

    IF v_today_uptime_sec < 1800 THEN
        RETURN jsonb_build_object(
            'success', false,
            'eligible', false,
            'uptime_minutes', round(v_today_uptime_sec / 60.0, 1),
            'required_minutes', 30,
            'error', format('Daily bonus requires at least 30 minutes of active node uptime today. Current: %s mins.',
                            round(v_today_uptime_sec / 60.0, 1))
        );
    END IF;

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

    PERFORM public._credit_today(p_user_id, 50);

    RETURN jsonb_build_object(
        'success', true,
        'claimed_points', 50,
        'new_total_points', v_new_total,
        'current_streak', v_streak,
        'claim_date', v_today,
        'rank_name', v_rank
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. set_node_connection: caller may only toggle their own nodes
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_node_connection(
    p_user_id UUID,
    p_node_id TEXT,
    p_is_connected BOOLEAN
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_rows INT;
BEGIN
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
        RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;

    UPDATE public.node_telemetry
       SET is_connected = p_is_connected,
           last_ping = CASE WHEN p_is_connected THEN now() ELSE last_ping END,
           mining_rate_per_min = CASE WHEN p_is_connected THEN mining_rate_per_min ELSE 0 END,
           updated_at = now()
      WHERE user_id = p_user_id AND node_id = p_node_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN jsonb_build_object('updated', v_rows, 'is_connected', p_is_connected);
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Referrals
--    Edges are materialised at link time: one row per ancestor with its tier
--    (1 = direct referrer, 2, 3). Commission is paid from those rows only.
-- ---------------------------------------------------------------------------

-- 5a. Internal linker (no caller check; used by the signup trigger and by the
--     public wrapper below). Rules:
--       - an account can be linked once (no second referrer, no re-linking)
--       - only within 7 days of the account being created
--       - never to yourself or to anyone in your own downline (no loops)
--     The +100 welcome bonus is added to welcome_points AND total_points.
CREATE OR REPLACE FUNCTION public._link_referral(p_child UUID, p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_parent  UUID;
    v_grand   UUID;
    v_great   UUID;
    v_email   TEXT;
    v_created TIMESTAMPTZ;
BEGIN
    IF p_child IS NULL OR COALESCE(trim(p_code), '') = '' THEN
        RETURN NULL;
    END IF;

    SELECT email, created_at INTO v_email, v_created FROM auth.users WHERE id = p_child;
    IF v_created IS NULL OR v_created < now() - interval '7 days' THEN
        RETURN NULL;
    END IF;

    -- Serialise concurrent link attempts for the same child.
    PERFORM pg_advisory_xact_lock(hashtext('link_referral:' || p_child::text));

    IF EXISTS (SELECT 1 FROM public.referral_edges WHERE child_id = p_child) THEN
        RETURN NULL;
    END IF;

    SELECT id INTO v_parent
      FROM public.profiles
     WHERE referral_code = upper(trim(p_code))
     LIMIT 1;

    IF v_parent IS NULL OR v_parent = p_child THEN
        RETURN NULL;
    END IF;
    -- Parent must not be anywhere in the child's downline (would create a loop).
    -- Walk the parent's direct-referrer chain upward; UNION + depth cap keep this
    -- finite even if legacy data already contains a loop.
    IF EXISTS (
        WITH RECURSIVE up(id, depth) AS (
            SELECT v_parent, 0
            UNION
            SELECT e.parent_id, up.depth + 1
              FROM public.referral_edges e
              JOIN up ON e.child_id = up.id AND e.tier = 1
             WHERE up.depth < 1000
        )
        SELECT 1 FROM up WHERE id = p_child
    ) THEN
        RETURN NULL;
    END IF;

    INSERT INTO public.referral_edges (parent_id, child_id, child_email, tier)
    VALUES (v_parent, p_child, v_email, 1)
    ON CONFLICT (parent_id, child_id) DO NOTHING;

    SELECT parent_id INTO v_grand FROM public.referral_edges
     WHERE child_id = v_parent AND tier = 1
     ORDER BY created_at LIMIT 1;

    IF v_grand IS NOT NULL AND v_grand <> p_child THEN
        INSERT INTO public.referral_edges (parent_id, child_id, child_email, tier)
        VALUES (v_grand, p_child, v_email, 2)
        ON CONFLICT (parent_id, child_id) DO NOTHING;

        SELECT parent_id INTO v_great FROM public.referral_edges
         WHERE child_id = v_grand AND tier = 1
         ORDER BY created_at LIMIT 1;

        IF v_great IS NOT NULL AND v_great <> p_child THEN
            INSERT INTO public.referral_edges (parent_id, child_id, child_email, tier)
            VALUES (v_great, p_child, v_email, 3)
            ON CONFLICT (parent_id, child_id) DO NOTHING;
        END IF;
    END IF;

    -- Welcome bonus for the referred user, once.
    UPDATE public.profiles
       SET welcome_points = welcome_points + 100,
           total_points = COALESCE(total_points, 0) + 100,
           updated_at = now()
     WHERE id = p_child AND welcome_points = 0;
    IF FOUND THEN
        PERFORM public._credit_today(p_child, 100);
    END IF;

    RETURN v_parent;
END;
$$;

-- 5b. Public RPC: the signed-in user may only link themselves.
CREATE OR REPLACE FUNCTION public.link_referral_signup(p_child UUID, p_code TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF auth.uid() IS NULL OR auth.uid() <> p_child THEN
        RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;
    RETURN public._link_referral(p_child, p_code);
END;
$$;

-- 5c. Commission: 20% / 10% / 5% to the stored tier-1/2/3 ancestors, once each.
--     (The old version walked the chain again from every stored ancestor, so
--     tier 2 was paid 30% and tier 3 45%, and people 4+ levels up were paid.)
CREATE OR REPLACE FUNCTION public.apply_referral_commission(p_child UUID, p_points NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    r RECORD;
    v_amount NUMERIC;
BEGIN
    IF p_points IS NULL OR p_points <= 0 THEN
        RETURN;
    END IF;

    FOR r IN
        -- Earliest edge per tier: legacy data may hold duplicates; pay one each.
        SELECT DISTINCT ON (tier) parent_id, tier
          FROM public.referral_edges
         WHERE child_id = p_child
           AND parent_id <> p_child
           AND tier BETWEEN 1 AND 3
         ORDER BY tier, created_at
    LOOP
        v_amount := round(p_points * CASE r.tier WHEN 1 THEN 0.20 WHEN 2 THEN 0.10 ELSE 0.05 END, 4);
        INSERT INTO public.referral_earnings (user_id, child_id, tier, points)
        VALUES (r.parent_id, p_child, r.tier, v_amount);
        UPDATE public.profiles
           SET total_points = COALESCE(total_points, 0) + v_amount,
               updated_at = now()
         WHERE id = r.parent_id;
        PERFORM public._credit_today(r.parent_id, v_amount, TRUE);
    END LOOP;
END;
$$;

-- 5d. Signup trigger: create the profile, seed today's stats row in the current
--     epoch, and link the referral code from sign-up metadata (covers email
--     sign-ups that must confirm their email before they have a session).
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

-- 5e. Devices: remove one of your own devices (frees a slot under the limit).
--     Points already earned stay on the profile.
CREATE OR REPLACE FUNCTION public.remove_node(p_node_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_rows INT;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
    END IF;
    DELETE FROM public.node_telemetry WHERE node_id = p_node_id AND user_id = auth.uid();
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN jsonb_build_object('removed', v_rows);
END;
$$;

-- 5f. Public stats: "online" means pinged in the last 3 minutes, not a flag that
--     stays TRUE when a browser closes without disconnecting.
CREATE OR REPLACE FUNCTION public.get_network_stats()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_nodes     INT;
    v_online    INT;
    v_points    NUMERIC;
    v_operators INT;
BEGIN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE is_connected AND last_ping > now() - interval '3 minutes'),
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
$$;

CREATE INDEX IF NOT EXISTS idx_nodes_ip_last_ping ON public.node_telemetry (ip_address, last_ping);

-- ---------------------------------------------------------------------------
-- 6. Function privileges: explicit allow-list only.
--    Postgres grants EXECUTE to PUBLIC by default, and earlier scripts granted
--    EXECUTE ON ALL FUNCTIONS to anon/authenticated. Undo both.
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.apply_referral_commission(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sweep_offline_nodes() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._link_referral(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._credit_today(UUID, NUMERIC, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._mark_today_live(UUID, INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._today_epoch_day() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_node(TEXT) FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.record_node_heartbeat(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, NUMERIC) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_daily_bonus(UUID) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_node_connection(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.link_referral_signup(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_node_heartbeat(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_bonus(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_node_connection(UUID, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.link_referral_signup(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_node(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_network_stats() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_historical_epoch_stats(INT) TO service_role;
GRANT EXECUTE ON FUNCTION public.sweep_offline_nodes() TO service_role;

-- New functions are private until explicitly granted.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
