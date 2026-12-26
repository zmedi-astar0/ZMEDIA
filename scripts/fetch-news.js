import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import WebSocket from "ws";
import { fetchActiveFeeds } from "../services/news-aggregator.js";
import supabaseConfig from "../js/supabase-config.js";

const root = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(root, "../.env") });

const supabaseUrl = supabaseConfig.url;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceRoleKey) {
  throw new Error("Set SUPABASE_SERVICE_ROLE_KEY before running the feed fetcher.");
}

const client = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
  realtime: { transport: WebSocket },
});

const results = await fetchActiveFeeds(client);
for (const result of results) {
  console.log(`${result.feed}: ${result.error || `${result.processed} entries processed`}`);
}
if (results.some((result) => result.error)) process.exitCode = 1;
