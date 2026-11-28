-- ==============================================================================
-- FIX: record_node_heartbeat RPC function syntax error
-- Resolves: "invalid reference to FROM-clause entry for table node_telemetry"
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/nudkbpzdqeflbiizogwk/sql/new
-- ==============================================================================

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
    v_today      DATE := now()::date;
    v_last_active DATE;
    v_streak     INT := 0;
    v_streak_mult NUMERIC := 1.0;
    v_welcome    NUMERIC := 0;
    v_par        UUID;
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_id is required';
    END IF;

    v_node_id := COALESCE(NULLIF(p_node_id, ''), 'node-' || substr(p_user_id::text, 1, 8));
    v_quality := LEAST(GREATEST(COALESCE(p_quality, 0), 0), 100);

    -- Connection-streak update (per UTC day).
    SELECT streak_days, last_active_date INTO v_streak, v_last_active
      FROM public.profiles WHERE id = p_user_id;
    IF v_last_active IS NULL OR v_last_active = v_today THEN
        IF COALESCE(v_streak, 0) = 0 THEN v_streak := 1; END IF;
    ELSIF v_last_active = v_today - 1 THEN
        v_streak := COALESCE(v_streak, 0) + 1;
    ELSE
        v_streak := 1;
    END IF;
    v_streak_mult := CASE WHEN v_streak >= 7 THEN 1.20 WHEN v_streak >= 3 THEN 1.10 ELSE 1.00 END;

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

    -- Award points whenever the node is connected and elapsed>0, scaled by a
    -- quality factor with a 0.25 FLOOR.
    v_quality_factor := GREATEST(0.25, LEAST(1.0, COALESCE(p_quality, 50) / 100.0));
    IF p_is_connected AND v_elapsed > 0 THEN
        v_up_delta := ROUND(((v_elapsed / 60.0) * 1.25 * v_quality_factor)::numeric, 4);
    ELSE
        v_up_delta := 0;
    END IF;
    v_net_delta := ROUND((COALESCE(p_added_mb, 0) * 1.5 * v_quality_factor)::numeric, 4);
    v_up_pts  := COALESCE(v_row.uptime_points, 0) + v_up_delta;
    v_net_pts := COALESCE(v_row.network_points, 0) + v_net_delta;

    v_total := round(v_up_pts + v_net_pts, 2);
    v_delta := GREATEST(0, v_total - v_prev_total);

    -- Fixed: removed "AS t" so column references to node_telemetry in ON CONFLICT work cleanly
    INSERT INTO public.node_telemetry (
        node_id, user_id, user_email, device_id, device_name, device_type, ip_address, ip_type,
        network_quality, is_connected, uptime_seconds, data_processed_mb,
        uptime_points, network_points, total_points, mining_rate_per_min, last_ping, updated_at
    ) VALUES (
        v_node_id, p_user_id, (SELECT email FROM public.profiles WHERE id = p_user_id), p_device_id, p_device_name, p_device_type,
        COALESCE(NULLIF(p_ip_address, ''), '127.0.0.1'), p_ip_type,
        v_quality, p_is_connected, v_elapsed, GREATEST(COALESCE(p_added_mb, 0), 0),
        v_up_delta, v_net_delta, v_delta,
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
        uptime_seconds    = COALESCE(node_telemetry.uptime_seconds, 0) + EXCLUDED.uptime_seconds,
        data_processed_mb = COALESCE(node_telemetry.data_processed_mb, 0) + EXCLUDED.data_processed_mb,
        uptime_points     = COALESCE(node_telemetry.uptime_points, 0) + EXCLUDED.uptime_points,
        network_points    = COALESCE(node_telemetry.network_points, 0) + EXCLUDED.network_points,
        total_points      = COALESCE(node_telemetry.total_points, 0) + EXCLUDED.total_points,
        mining_rate_per_min = EXCLUDED.mining_rate_per_min,
        last_ping         = now(),
        updated_at        = now();

    -- Upsert today's live daily_epoch_stats row (INCREMENTAL)
    v_up_delta  := GREATEST(0, v_up_pts  - COALESCE(v_row.uptime_points, 0));
    v_net_delta := GREATEST(0, v_net_pts - COALESCE(v_row.network_points, 0));
    v_delta     := GREATEST(0, v_total - v_prev_total);

    INSERT INTO public.daily_epoch_stats (
        user_id, epoch, day_number, date_label, uptime_hours, data_mb,
        uptime_points, bandwidth_points, referral_points, total_points, is_live, updated_at
    ) VALUES (
        p_user_id, 1, EXTRACT(DAY FROM now())::INT, to_char(now(), 'Mon DD'),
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

    -- Propagate 3-tier referral commission on the positive delta only
    IF v_delta > 0 THEN
        PERFORM public.apply_referral_commission(p_user_id, v_delta);
    END IF;

    -- Two-sided +1,000 welcome boost after 24h (86,400s) verified uptime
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

    -- Update user profile total points and rank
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
        'streak_days', v_streak,
        'streak_multiplier', v_streak_mult,
        'welcome_boost_awarded', v_welcome,
        'today_points', COALESCE((
            SELECT total_points FROM public.daily_epoch_stats
             WHERE user_id = p_user_id AND epoch = 1
               AND day_number = EXTRACT(DAY FROM now())::INT
        ), 0)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.record_node_heartbeat(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, TEXT, NUMERIC) TO authenticated, anon;
