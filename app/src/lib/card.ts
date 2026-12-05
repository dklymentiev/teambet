// Server side: what a link preview may know about a market, read with no session through
// public.market_card() (the only function anon may run). Used by the share card image and the
// page title of a shared link.
import { createClient } from "@aws-amplifygen3/backend-client-js";

export type Card = {
  team_name: string; question: string; status: "open" | "settled" | "cancelled"; outcome: boolean | null;
  closes_at: string; yes_pool: number; no_pool: number;
};

export async function loadCard(marketId: string): Promise<Card | null> {
  // A fresh anonymous client per request: never the browser's signed-in singleton.
  const db = createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!);
  const { data, error } = await db.rpc("market_card", { p_market: marketId });
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as Card;
}
