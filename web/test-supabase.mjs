import { createClient } from "@supabase/supabase-js";
import fs from "fs";

const envPath = fs.existsSync("web/.env.local") ? "web/.env.local" : ".env.local";
const env = fs.readFileSync(envPath, "utf8");
const urlMatch = env.match(/NEXT_PUBLIC_SUPABASE_URL=([^\r\n]+)/);
const keyMatch = env.match(/NEXT_PUBLIC_SUPABASE_ANON_KEY=([^\r\n]+)/);
const url = urlMatch ? urlMatch[1].trim() : "";
const key = keyMatch ? keyMatch[1].trim() : "";

console.log("Supabase URL:", url);
const client = createClient(url, key);

async function run() {
  const { data: nodes, error: nodeErr } = await client.from("node_telemetry").select("*").limit(1);
  console.log("node_telemetry table:", { count: nodes?.length, error: nodeErr });

  const { data: profiles, error: profErr } = await client.from("profiles").select("*").limit(1);
  console.log("profiles table:", { count: profiles?.length, error: profErr });

  const { data: rpc, error: rpcErr } = await client.rpc("record_node_heartbeat", {
    p_user_id: "00000000-0000-0000-0000-000000000000",
    p_device_id: "test-device",
  });
  console.log("record_node_heartbeat RPC:", { rpc, error: rpcErr });
}

run();
