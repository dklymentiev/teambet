// Data access and the game arithmetic shared by the screens. The database enforces every
// rule (see migrations/); this file only reads and presents.
import { backend } from "@/lib/backend";

export type Team = { id: string; name: string; invite_code: string; created_by: string };
export type Member = { team_id: string; user_id: string; display_name: string; created_at: string };
export type Market = {
  id: string; team_id: string; question: string; rules: string | null; created_by: string;
  closes_at: string; status: "open" | "settled" | "cancelled"; outcome: boolean | null;
  settled_at: string | null; created_at: string;
};
export type Pool = { market_id: string; yes_pool: number; no_pool: number; bettors: number };
export type Standing = { user_id: string; display_name: string; balance: number; bets: number; wins: number };
export type Bet = { id: string; market_id: string; user_id: string; side: boolean; amount: number; created_at: string };

export const START_COINS = 1000;

// open: taking bets. waiting: deadline passed, the author has not called it. done: settled or cancelled.
export function phase(m: Market, now = Date.now()): "open" | "waiting" | "done" {
  if (m.status !== "open") return "done";
  return new Date(m.closes_at).getTime() > now ? "open" : "waiting";
}

// Share of the pot on Yes, in percent. An empty pot is a draw.
export function yesPct(p?: Pool): number {
  const t = (p?.yes_pool ?? 0) + (p?.no_pool ?? 0);
  return t ? Math.round(((p?.yes_pool ?? 0) / t) * 100) : 50;
}

// Same parimutuel rule as public.bet_payout(): winners split the pot by stake; if nobody
// backed the outcome, everybody gets the stake back.
export function payout(bet: Bet, m: Market, p?: Pool): number {
  if (m.status === "cancelled") return bet.amount;
  if (m.status !== "settled" || !p) return 0;
  const total = p.yes_pool + p.no_pool;
  const win = m.outcome ? p.yes_pool : p.no_pool;
  if (win === 0) return bet.amount;
  return bet.side === m.outcome ? Math.floor((bet.amount * total) / win) : 0;
}

export type TeamView = {
  team: Team; members: Member[]; markets: Market[]; pools: Map<string, Pool>;
  standings: Standing[]; bets: Bet[];
};

function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

export async function loadTeam(teamId: string): Promise<TeamView> {
  const db = backend();
  const [team, members, markets, pools, standings] = await Promise.all([
    db.from("teams").select("*").eq("id", teamId).maybeSingle(),
    db.from("members").select("*").eq("team_id", teamId),
    db.from("markets").select("*").eq("team_id", teamId).order("closes_at"),
    db.rpc("market_pools", { p_team: teamId }),
    db.rpc("team_standings", { p_team: teamId }),
  ]);
  const t = must<Team | null>(team, "team");
  if (!t) throw new Error("This team does not exist, or you are not in it.");
  const ms = must<Market[]>(markets, "markets");
  // RLS returns your own bets plus everyone's on markets that stopped taking bets.
  const bets = ms.length
    ? must<Bet[]>(await db.from("bets").select("*").in("market_id", ms.map((m) => m.id)), "bets")
    : [];
  return {
    team: t,
    members: must<Member[]>(members, "members"),
    markets: ms,
    pools: new Map(must<Pool[]>(pools, "pools").map((p) => [p.market_id, p])),
    standings: must<Standing[]>(standings, "standings"),
    bets,
  };
}

// A title is earned from the record, never assigned. The record counts only bets on settled
// markets (`decided`): an open bet is not wrong yet. team_standings.bets counts every bet.
export function title(s: Standing, decided: number): string {
  if (s.bets === 0) return "Watching from the bench";
  if (s.balance === 0) return "Bold and broke";
  if (decided === 0) return "Waiting for the first verdict";
  const rate = s.wins / decided;
  const record = `${s.wins} of ${decided} right`;
  if (decided >= 3 && rate >= 0.7) return `Oracle, ${record}`;
  if (rate >= 0.5) return `Sharp eye, ${record}`;
  if (rate >= 0.3) return `Gut feeling, ${record}`;
  return `Coin flipper, ${record}`;
}

const PALETTE = ["#2F5BFF", "#8E44FF", "#00A37A", "#FF8A1F", "#555555", "#FF3D6E", "#0090C8"];
export function colour(userId: string): string {
  let h = 0;
  for (const c of userId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export const fmt = (v: number) => Math.round(v).toLocaleString("en-US");

export function day(iso: string | number): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
export function weekdayDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
export function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "Betting closed";
  const h = Math.floor(ms / 3.6e6), d = Math.floor(h / 24);
  if (d > 0) return `${d} day${d > 1 ? "s" : ""} ${h % 24} hours left`;
  const m = Math.floor(ms / 6e4) % 60;
  return h > 0 ? `${h} hours ${m} min left` : `${m} min left`;
}
export function ago(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "Yesterday";
  return day(iso);
}
