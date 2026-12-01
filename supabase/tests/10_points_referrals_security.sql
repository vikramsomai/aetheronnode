-- Regression tests for the points, referral, device and security rules.
-- Run on a THROWAWAY database after 00_supabase_stub.sql, schema.sql and both
-- 2026-12 migrations (see .github/workflows/ci.yml). Every check raises an
-- error on failure, so `psql -v ON_ERROR_STOP=1` exits non-zero.
\set ON_ERROR_STOP 1
SET client_min_messages = notice;

CREATE OR REPLACE FUNCTION pg_temp.ok(cond BOOLEAN, msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF cond IS NOT TRUE THEN
        RAISE EXCEPTION 'FAIL: %', msg;
    END IF;
    RAISE NOTICE 'ok - %', msg;
END $$;

-- Runs sql and requires an error whose message matches pattern.
CREATE OR REPLACE FUNCTION pg_temp.fails(sql TEXT, pattern TEXT, msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE sql;
    RAISE EXCEPTION 'FAIL: % (no error raised)', msg;
EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    IF SQLERRM !~* pattern THEN
        RAISE EXCEPTION 'FAIL: % (got "%")', msg, SQLERRM;
    END IF;
    RAISE NOTICE 'ok - %', msg;
END $$;

CREATE OR REPLACE FUNCTION pg_temp.act_as(u UUID) RETURNS VOID LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claim.sub', u::text, false) $$;

-- One heartbeat from user u / node n / ip, after pretending the previous one was
-- gap_s seconds ago.
CREATE OR REPLACE FUNCTION pg_temp.hb(u UUID, n TEXT, ip TEXT, gap_s INT DEFAULT 60, q INT DEFAULT 100) RETURNS JSONB LANGUAGE plpgsql AS $$
BEGIN
    UPDATE public.node_telemetry SET last_ping = now() - make_interval(secs => gap_s) WHERE node_id = n;
    PERFORM pg_temp.act_as(u);
    RETURN public.record_node_heartbeat(u, n || '-dev', p_quality => q, p_node_id => n, p_ip_address => ip);
END $$;

-- Users. Referral chain via sign-up metadata: x <- gg <- g <- p <- c
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('c1000000-0000-0000-0000-000000000000', 'x@test', '{}');
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('c2000000-0000-0000-0000-000000000000', 'gg@test', '{"referralCode":"AETH-C10000000000"}');
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('c3000000-0000-0000-0000-000000000000', 'g@test', '{"referralCode":"AETH-C20000000000"}');
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('c4000000-0000-0000-0000-000000000000', 'p@test', '{"referralCode":"aeth-c30000000000 "}');
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('c5000000-0000-0000-0000-000000000000', 'c@test', '{"referralCode":"AETH-C40000000000"}');
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('c6000000-0000-0000-0000-000000000000', 'other@test', '{"referralCode":"NOPE"}');
INSERT INTO auth.users (id, email, created_at) VALUES ('c7000000-0000-0000-0000-000000000000', 'old@test', now() - interval '8 days');
INSERT INTO auth.users (id, email) VALUES ('c8000000-0000-0000-0000-000000000000', 'solo@test');

DO $$
DECLARE
    x UUID := 'c1000000-0000-0000-0000-000000000000';
    gg UUID := 'c2000000-0000-0000-0000-000000000000';
    g UUID := 'c3000000-0000-0000-0000-000000000000';
    p UUID := 'c4000000-0000-0000-0000-000000000000';
    c UUID := 'c5000000-0000-0000-0000-000000000000';
    other UUID := 'c6000000-0000-0000-0000-000000000000';
    old UUID := 'c7000000-0000-0000-0000-000000000000';
    solo UUID := 'c8000000-0000-0000-0000-000000000000';
    r JSONB;
    v NUMERIC;
    n INT;
    code TEXT;
BEGIN
    -- ---------------- privileges ----------------
    PERFORM pg_temp.ok(NOT has_function_privilege('anon', 'public.record_node_heartbeat(uuid,text,text,text,text,text,integer,boolean,text,numeric)', 'EXECUTE'), 'anon cannot call record_node_heartbeat');
    PERFORM pg_temp.ok(has_function_privilege('authenticated', 'public.record_node_heartbeat(uuid,text,text,text,text,text,integer,boolean,text,numeric)', 'EXECUTE'), 'authenticated can call record_node_heartbeat');
    PERFORM pg_temp.ok(NOT has_function_privilege('anon', 'public.apply_referral_commission(uuid,numeric)', 'EXECUTE'), 'anon cannot call apply_referral_commission');
    PERFORM pg_temp.ok(NOT has_function_privilege('authenticated', 'public.apply_referral_commission(uuid,numeric)', 'EXECUTE'), 'authenticated cannot call apply_referral_commission');
    PERFORM pg_temp.ok(NOT has_function_privilege('authenticated', 'public._credit_today(uuid,numeric,boolean)', 'EXECUTE'), 'authenticated cannot call _credit_today');
    PERFORM pg_temp.ok(NOT has_function_privilege('authenticated', 'public._link_referral(uuid,text)', 'EXECUTE'), 'authenticated cannot call _link_referral');
    PERFORM pg_temp.ok(NOT has_function_privilege('authenticated', 'public.consume_extension_link_code(text)', 'EXECUTE'), 'authenticated cannot consume link codes');
    PERFORM pg_temp.ok(has_function_privilege('service_role', 'public.consume_extension_link_code(text)', 'EXECUTE'), 'service_role can consume link codes');
    PERFORM pg_temp.ok(has_function_privilege('authenticated', 'public.create_extension_link_code()', 'EXECUTE'), 'authenticated can create link codes');
    PERFORM pg_temp.ok(has_function_privilege('anon', 'public.get_network_stats()', 'EXECUTE'), 'anon can read network stats');
    PERFORM pg_temp.ok(NOT has_table_privilege('authenticated', 'public.profiles', 'INSERT'), 'API roles cannot insert profiles');
    PERFORM pg_temp.ok(NOT has_table_privilege('anon', 'public.datacenter_ip_ranges', 'SELECT'), 'anon cannot read datacenter ranges');

    -- ---------------- identity ----------------
    PERFORM pg_temp.act_as(x);
    PERFORM pg_temp.fails(format('SELECT public.record_node_heartbeat(%L, ''d'')', gg), 'not authorized', 'heartbeat for another user is refused');
    PERFORM pg_temp.fails(format('SELECT public.set_node_connection(%L, ''n'', true)', gg), 'not authorized', 'toggling another user''s node is refused');

    -- ---------------- signup: pioneers + referral links ----------------
    SELECT count(*) INTO n FROM public.profiles WHERE email LIKE '%@test' AND pioneer_number IS NOT NULL;
    PERFORM pg_temp.ok(n = 8, 'every early account gets a pioneer number');
    SELECT count(DISTINCT pioneer_number) INTO n FROM public.profiles WHERE email LIKE '%@test';
    PERFORM pg_temp.ok(n = 8, 'pioneer numbers are unique');
    PERFORM pg_temp.ok((SELECT pioneer_number FROM public.profiles WHERE id = x) < (SELECT pioneer_number FROM public.profiles WHERE id = c), 'pioneer numbers follow signup order');

    PERFORM pg_temp.ok((SELECT parent_id FROM public.referral_edges WHERE child_id = c AND tier = 1) = p, 'signup metadata links c to p');
    PERFORM pg_temp.ok((SELECT parent_id FROM public.referral_edges WHERE child_id = c AND tier = 2) = g, 'tier 2 is g');
    PERFORM pg_temp.ok((SELECT parent_id FROM public.referral_edges WHERE child_id = c AND tier = 3) = gg, 'tier 3 is gg');
    PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.referral_edges WHERE child_id = c AND parent_id = x), 'x (4 levels up) is not linked to c');
    PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.profiles WHERE id = other), 'a bad referral code does not block signup');
    PERFORM pg_temp.ok((SELECT welcome_points = 100 AND total_points = 100 FROM public.profiles WHERE id = c), 'referred user gets +100 in welcome and total');

    -- link rules
    PERFORM pg_temp.act_as(c);
    PERFORM pg_temp.ok(public.link_referral_signup(c, 'AETH-C60000000000') IS NULL, 'a second referrer is refused');
    PERFORM pg_temp.act_as(x);
    PERFORM pg_temp.ok(public.link_referral_signup(x, 'AETH-C50000000000') IS NULL, 'joining your own downline (loop) is refused');
    PERFORM pg_temp.ok(public.link_referral_signup(x, 'AETH-C10000000000') IS NULL, 'self-referral is refused');
    PERFORM pg_temp.act_as(old);
    PERFORM pg_temp.ok(public.link_referral_signup(old, 'AETH-C10000000000') IS NULL, 'accounts older than 7 days cannot link');
    PERFORM pg_temp.act_as(other);
    PERFORM pg_temp.ok(public.link_referral_signup(other, 'AETH-C10000000000') = x, 'a new account can link a valid code later');

    -- commission: 20 / 10 / 5, once each
    DELETE FROM public.referral_earnings;
    PERFORM public.apply_referral_commission(c, 100);
    PERFORM pg_temp.ok((SELECT sum(points) FROM public.referral_earnings WHERE user_id = p) = 20, 'tier 1 gets 20%');
    PERFORM pg_temp.ok((SELECT sum(points) FROM public.referral_earnings WHERE user_id = g) = 10, 'tier 2 gets 10%');
    PERFORM pg_temp.ok((SELECT sum(points) FROM public.referral_earnings WHERE user_id = gg) = 5, 'tier 3 gets 5%');
    PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.referral_earnings WHERE user_id = x), 'nobody above tier 3 is paid');
    -- keep profile totals consistent with the ledger for the reconciliation check
    UPDATE public.profiles SET total_points = total_points - 20 WHERE id = p;
    UPDATE public.profiles SET total_points = total_points - 10 WHERE id = g;
    UPDATE public.profiles SET total_points = total_points - 5 WHERE id = gg;
    UPDATE public.daily_epoch_stats SET referral_points = 0, total_points = total_points - referral_points WHERE user_id IN (p, g, gg);
    DELETE FROM public.referral_earnings;

    -- ---------------- heartbeat accrual ----------------
    r := pg_temp.hb(solo, 'solo-1', '198.51.100.10');
    PERFORM pg_temp.ok((r->>'uptime_seconds')::int = 0, 'first heartbeat credits no time');
    r := pg_temp.hb(solo, 'solo-1', '198.51.100.10', 60);
    PERFORM pg_temp.ok((r->>'uptime_seconds')::int = 60, '60s gap credits 60s');
    PERFORM pg_temp.ok((r->>'data_processed_mb')::numeric = 1.6, 'data is derived on the server (1.6 MB/min at full quality)');
    PERFORM pg_temp.ok((r->>'pioneer_multiplier')::numeric = 2.0 AND (r->>'uptime_points')::numeric = 2.5, 'pioneer earns 2x uptime points (2.5 for one minute)');

    r := pg_temp.hb(solo, 'solo-1', '198.51.100.10', 2);
    PERFORM pg_temp.ok((r->>'throttled')::boolean AND (r->>'uptime_seconds')::int = 60, 'a heartbeat within 20s is throttled and changes nothing');

    r := pg_temp.hb(solo, 'solo-1', '198.51.100.10', 140);
    PERFORM pg_temp.ok((r->>'uptime_seconds')::int = 200, 'a 140s gap (one missed beat) is credited');
    r := pg_temp.hb(solo, 'solo-1', '198.51.100.10', 600);
    PERFORM pg_temp.ok((r->>'uptime_seconds')::int = 200, 'a 600s gap (offline) earns nothing');

    UPDATE public.profiles SET pioneer_number = NULL WHERE id = gg;
    PERFORM pg_temp.hb(gg, 'gg-1', '198.51.100.20');
    r := pg_temp.hb(gg, 'gg-1', '198.51.100.20', 60);
    PERFORM pg_temp.ok((r->>'pioneer_multiplier')::numeric = 1.0 AND (r->>'uptime_points')::numeric = 1.25, 'non-pioneer earns 1x (1.25 per minute)');

    -- datacenter IPs earn nothing
    INSERT INTO public.datacenter_ip_ranges (cidr, provider) VALUES ('203.0.113.0/24', 'test') ON CONFLICT DO NOTHING;
    PERFORM pg_temp.hb(g, 'g-dc', '203.0.113.5');
    r := pg_temp.hb(g, 'g-dc', '203.0.113.5', 60);
    PERFORM pg_temp.ok(r->>'ip_type' = 'datacenter' AND (r->>'uptime_seconds')::int = 0, 'datacenter IP is classified and earns nothing');
    PERFORM public.remove_node('g-dc');

    -- devices: 3 active per account; idle 8 days frees a slot; removal works
    PERFORM pg_temp.hb(x, 'x-1', '198.51.100.30');
    PERFORM pg_temp.hb(x, 'x-2', '198.51.100.31');
    PERFORM pg_temp.hb(x, 'x-3', '198.51.100.32');
    PERFORM pg_temp.act_as(x);
    PERFORM pg_temp.fails(format('SELECT public.record_node_heartbeat(%L, ''x-4-dev'', p_node_id => ''x-4'')', x), 'device limit', 'a 4th active device is refused');
    UPDATE public.node_telemetry SET last_ping = now() - interval '8 days' WHERE node_id = 'x-3';
    PERFORM pg_temp.hb(x, 'x-4', '198.51.100.33');
    PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.node_telemetry WHERE node_id = 'x-4'), 'a device idle 8 days no longer counts');
    PERFORM pg_temp.act_as(gg);
    PERFORM pg_temp.ok((public.remove_node('x-1')->>'removed')::int = 0, 'another user cannot remove your device');
    PERFORM pg_temp.act_as(x);
    PERFORM pg_temp.ok((public.remove_node('x-3')->>'removed')::int = 1, 'owner can remove an old device');
    PERFORM pg_temp.act_as(gg);
    PERFORM pg_temp.fails(format('SELECT public.record_node_heartbeat(%L, ''d'', p_node_id => ''x-1'')', gg), 'another account', 'cannot write to another account''s node id');

    -- per-IP: only the 3 longest-running nodes on one IP earn
    PERFORM pg_temp.hb(solo, 'ip-1', '192.0.2.50');
    PERFORM pg_temp.hb(gg, 'ip-2', '192.0.2.50');
    PERFORM pg_temp.hb(p, 'ip-3', '192.0.2.50');
    PERFORM pg_temp.hb(other, 'ip-4', '192.0.2.50');
    UPDATE public.node_telemetry SET created_at = now() - interval '10 minutes' WHERE node_id = 'ip-1';
    UPDATE public.node_telemetry SET created_at = now() - interval '9 minutes' WHERE node_id = 'ip-2';
    UPDATE public.node_telemetry SET created_at = now() - interval '8 minutes' WHERE node_id = 'ip-3';
    PERFORM pg_temp.hb(solo, 'ip-1', '192.0.2.50');
    PERFORM pg_temp.hb(gg, 'ip-2', '192.0.2.50');
    PERFORM pg_temp.hb(p, 'ip-3', '192.0.2.50');
    r := pg_temp.hb(other, 'ip-4', '192.0.2.50');
    PERFORM pg_temp.ok((r->>'ip_limited')::boolean AND (r->>'uptime_seconds')::int = 0, 'the 4th node on one IP earns nothing');
    PERFORM pg_temp.ok((SELECT uptime_seconds FROM public.node_telemetry WHERE node_id = 'ip-3') = 60, 'the first 3 nodes on that IP earn');

    -- ---------------- referral milestone (100 h) ----------------
    PERFORM pg_temp.hb(c, 'c-1', '198.51.100.40');
    UPDATE public.node_telemetry SET uptime_seconds = 359950 WHERE node_id = 'c-1';
    v := (SELECT total_points FROM public.profiles WHERE id = p);
    r := pg_temp.hb(c, 'c-1', '198.51.100.40', 60);
    PERFORM pg_temp.ok((r->>'milestone_awarded')::numeric = 5000, 'referred user gets +5,000 at 100 hours');
    PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.referral_earnings WHERE user_id = p AND child_id = c AND kind = 'milestone' AND points = 2500), 'direct referrer gets +2,500 (milestone ledger entry)');
    PERFORM pg_temp.ok((SELECT total_points FROM public.profiles WHERE id = p) - v >= 2500, 'referrer total includes the +2,500');
    r := pg_temp.hb(c, 'c-1', '198.51.100.40', 60);
    PERFORM pg_temp.ok((r->>'milestone_awarded')::numeric = 0, 'the milestone is paid only once');
    PERFORM pg_temp.ok((SELECT count(*) FROM public.referral_earnings WHERE kind = 'milestone') = 1, 'one milestone ledger entry');

    -- ---------------- daily bonus ----------------
    PERFORM pg_temp.act_as(gg);
    PERFORM pg_temp.ok((public.claim_daily_bonus(gg)->>'eligible')::boolean = false, 'daily bonus needs 30 minutes today');
    UPDATE public.daily_epoch_stats d SET uptime_seconds = 1800
      FROM public._today_epoch_day() t
     WHERE d.user_id = gg AND d.epoch = t.o_epoch AND d.day_number = t.o_day;
    PERFORM pg_temp.ok((public.claim_daily_bonus(gg)->>'success')::boolean, 'daily bonus pays after 30 minutes');
    PERFORM pg_temp.ok((public.claim_daily_bonus(gg)->>'already_claimed')::boolean, 'daily bonus pays once per day');

    -- ---------------- daily ledger reconciliation ----------------
    SELECT count(*) INTO n
      FROM public.profiles pr
     WHERE pr.email LIKE '%@test'
       AND pr.total_points <> COALESCE((SELECT sum(total_points) FROM public.daily_epoch_stats d WHERE d.user_id = pr.id), 0);
    PERFORM pg_temp.ok(n = 0, 'for every user, the daily rows add up to the account total');
    SELECT count(*) INTO n FROM public.daily_epoch_stats WHERE is_live
       AND (epoch, day_number) <> (SELECT o_epoch, o_day FROM public._today_epoch_day());
    PERFORM pg_temp.ok(n = 0, 'only today''s row is live');

    -- ---------------- extension link codes ----------------
    PERFORM pg_temp.act_as(solo);
    code := public.create_extension_link_code();
    PERFORM pg_temp.ok(code ~ '^AETH-[0-9A-F]{5}-[0-9A-F]{5}$', 'link code has the AETH-XXXXX-XXXXX format');
    PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.extension_link_codes WHERE code_hash = code), 'only a hash of the code is stored');
    PERFORM pg_temp.ok(public.consume_extension_link_code(lower(code)) = solo, 'a code redeems once for its user (case-insensitive)');
    PERFORM pg_temp.ok(public.consume_extension_link_code(code) IS NULL, 'a used code cannot be redeemed again');
    code := public.create_extension_link_code();
    UPDATE public.extension_link_codes SET expires_at = now() - interval '1 second' WHERE user_id = solo;
    PERFORM pg_temp.ok(public.consume_extension_link_code(code) IS NULL, 'an expired code cannot be redeemed');
    PERFORM set_config('request.jwt.claim.sub', '', false);
    PERFORM pg_temp.fails('SELECT public.create_extension_link_code()', 'not authorized', 'creating a code needs a signed-in user');

    -- ---------------- pruning keeps history ----------------
    INSERT INTO public.daily_epoch_stats (user_id, epoch, day_number, date_label, total_points, is_live, created_at)
    VALUES (solo, 1, 2, 'old empty', 0, FALSE, now() - interval '90 days'),
           (solo, 1, 3, 'old earned', 42, FALSE, now() - interval '90 days');
    PERFORM public.prune_historical_epoch_stats(60);
    PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.daily_epoch_stats WHERE user_id = solo AND date_label = 'old empty'), 'pruning removes old empty rows');
    PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.daily_epoch_stats WHERE user_id = solo AND date_label = 'old earned'), 'pruning keeps rows with points');

    RAISE NOTICE 'ALL TESTS PASSED';
END $$;
