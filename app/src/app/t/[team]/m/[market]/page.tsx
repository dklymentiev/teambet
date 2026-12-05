"use client";

// One bet: the tug of war, the rule, the bet slip while it is open, the
// author's verdict buttons once betting closes, and who won what when it is done.
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Bar, Message, Screen, SignIn, Tug } from "@/components/ui";
import { backend } from "@/lib/backend";
import { fmt, loadTeam, payout, phase, timeLeft, weekdayDate, yesPct, type TeamView } from "@/lib/data";
import { useSession, type User } from "@/lib/session";

export default function MarketPage() {
  const { team, market } = useParams<{ team: string; market: string }>();
  const s = useSession();
  if (s.state === "loading") return <Screen><Bar /><Message title="Loading..." /></Screen>;
  if (s.state === "out") return <Screen><Bar /><Message title="Sign in to see this bet"><SignIn /></Message></Screen>;
  return <Market teamId={team} marketId={market} user={s.user} />;
}

function Market({ teamId, marketId, user }: { teamId: string; marketId: string; user: User }) {
  const [v, setV] = useState<TeamView | null>(null);
  const [err, setErr] = useState("");
  const reload = useCallback(() => { loadTeam(teamId).then(setV, (e) => setErr(String(e.message ?? e))); }, [teamId]);
  useEffect(reload, [reload]);
  const knot = useRef<HTMLDivElement>(null);

  if (err) return <Screen><Bar user={user} /><Message title="Could not open this bet"><p className="error">{err}</p></Message></Screen>;
  if (!v) return <Screen><Bar user={user} /><Message title="Loading..." /></Screen>;
  const m = v.markets.find((x) => x.id === marketId);
  if (!m) return <Screen><Bar user={user} team={v.team} /><Message title="This bet is not in this team" /></Screen>;

  const pool = v.pools.get(m.id);
  const me = v.standings.find((x) => x.user_id === user.id);
  const name = (id: string) => v.members.find((x) => x.user_id === id)?.display_name ?? "Someone";
  const ph = phase(m);
  const bets = v.bets.filter((b) => b.market_id === m.id);

  return (
    <Screen>
      <Bar user={user} team={v.team} balance={me?.balance} />
      <div className="question">
        <main>
          <p className="asked"><Avatar id={m.created_by} name={name(m.created_by)} size={26} />
            {m.created_by === user.id ? "You" : name(m.created_by)} started this bet on {weekdayDate(m.created_at)}</p>
          <h1 className="q-title">{m.question}</h1>
          <span className="clock">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            {ph === "open" ? timeLeft(m.closes_at) : ph === "waiting" ? "Betting closed, waiting for the verdict"
              : m.status === "cancelled" ? "Cancelled" : `Done: ${m.outcome ? "Yes" : "No"} won`}
          </span>
          <div ref={knot}><Arena yes={pool?.yes_pool ?? 0} no={pool?.no_pool ?? 0} bettors={pool?.bettors ?? 0} /></div>
          {m.rules && <div className="how"><h3>How we find out</h3><p>{m.rules} {name(m.created_by)} calls it.</p></div>}
          {ph === "open" ? (
            <div className="secret">
              <span className="lock"><svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true"><rect x="2" y="8" width="12" height="9" rx="2" fill="none" stroke="#000" strokeWidth="2" /><path d="M5 8V5.5a3 3 0 016 0V8" fill="none" stroke="#000" strokeWidth="2" /></svg></span>
              <p><strong>Who bet what is a secret until {weekdayDate(m.closes_at)}.</strong> You see how hard each team pulls, not who is in it. No copying the boss.</p>
            </div>
          ) : (
            <ul className="bets" aria-label="All bets">
              {bets.length === 0 && <li className="muted">Nobody bet.</li>}
              {bets.map((b) => {
                const back = payout(b, m, pool);
                return (
                  <li key={b.id}>
                    <span><b>{name(b.user_id)}</b> {fmt(b.amount)} on {b.side ? "Yes" : "No"}</span>
                    {ph === "done" && <span className={back > b.amount ? "plus" : back < b.amount ? "minus" : "muted"}>{back - b.amount >= 0 ? "+" : ""}{fmt(back - b.amount)}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </main>
        <aside className="slip">
          {ph === "open" && <Slip marketId={m.id} pool={{ y: pool?.yes_pool ?? 0, n: pool?.no_pool ?? 0 }} balance={me?.balance ?? 0} onBet={reload} target={knot} />}
          {ph === "waiting" && (m.created_by === user.id ? <Verdict marketId={m.id} onDone={reload} /> : (
            <><h2>Betting is closed</h2><p className="lede">{name(m.created_by)} started this bet and calls the result.</p></>
          ))}
          {ph === "done" && <Result mine={bets.filter((b) => b.user_id === user.id).reduce((a, b) => a + payout(b, m, pool) - b.amount, 0)} any={bets.some((b) => b.user_id === user.id)} />}
        </aside>
      </div>
    </Screen>
  );
}

function Arena({ yes: y, no: n, bettors }: { yes: number; no: number; bettors: number }) {
  const pct = yesPct({ market_id: "", yes_pool: y, no_pool: n, bettors });
  return (
    <div className="arena big">
      <div className="teams">
        <div className="team-name y-t">Team Yes<small>{fmt(y)} coins</small></div>
        <div className="team-name n-t right">Team No<small>{fmt(n)} coins</small></div>
      </div>
      <Tug yes={pct} label="Tug of war between Yes and No" />
      <div className="pull"><span className="y-t">{pct}%</span><span className="hint">{bettors} player{bettors === 1 ? "" : "s"} in</span><span className="n-t">{100 - pct}%</span></div>
    </div>
  );
}

function Slip({ marketId, pool, balance, onBet, target }: {
  marketId: string; pool: { y: number; n: number }; balance: number; onBet: () => void; target: React.RefObject<HTMLDivElement | null>;
}) {
  const [side, setSide] = useState<"y" | "n">("y");
  const [amt, setAmt] = useState(Math.min(100, balance));
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const a = Math.max(0, Math.min(balance, Math.floor(amt) || 0));
  const word = side === "y" ? "Yes" : "No";
  // Parimutuel: if your side wins, you take your share of the whole pot, your coins included.
  const mineSide = (side === "y" ? pool.y : pool.n) + a, total = pool.y + pool.n + a;
  const win = a ? (a / mineSide) * total : 0;

  async function place() {
    if (!a) return;
    setBusy(true); setErr("");
    const { data, error } = await backend().rpc("place_bet", { p_market: marketId, p_side: side === "y", p_amount: a });
    setBusy(false);
    if (error) return setErr(error.message);
    flyChips(btn.current, target.current);
    setMsg(data === 0 ? `All in on ${word}. Bold. Fingers crossed.` : `You joined Team ${word} with ${fmt(a)} coins. ${fmt(data as number)} left in your pocket.`);
    setAmt(0);
    onBet();
  }

  return (
    <>
      <h2>Pick a side</h2>
      <p className="lede">Put your coins where your mouth is.</p>
      <div className="pick">
        <button className="y" aria-pressed={side === "y"} onClick={() => setSide("y")}>Yes</button>
        <button className="n" aria-pressed={side === "n"} onClick={() => setSide("n")}>No</button>
      </div>
      <p className="stack-label">Throw in chips</p>
      <div className="stack">
        {[10, 50, 100].map((c) => <button key={c} className="chip" onClick={() => setAmt(Math.min(balance, a + c))}>{c}</button>)}
        <button className="chip all" onClick={() => setAmt(balance)}>All in</button>
      </div>
      <div className="amount">
        <span className="coin">c</span>
        <input type="number" min={0} max={balance} value={amt} inputMode="numeric" aria-label="Coins to bet" onChange={(e) => setAmt(+e.target.value)} />
      </div>
      <button className="link" onClick={() => setAmt(0)}>Start over</button>
      <div className="prize">
        <p>If <span className="x">{word}</span> wins, you take home</p>
        <strong>{fmt(win)}</strong>
        <p>coins, <span className="x">{a ? (win / a).toFixed(1) : 0}x</span> your bet</p>
      </div>
      <button ref={btn} className="btn" disabled={!a || busy} onClick={place}>{a ? `Bet ${fmt(a)} on ${word}` : balance ? "Throw in some chips first" : "No coins left"}</button>
      <p className="fine">The winning team splits the whole pot by the size of each bet. Play coins only. Nobody loses real money, only pride.</p>
      {msg && <p className="toast" role="status">{msg}</p>}
      {err && <p className="error" style={{ marginTop: 12 }}>{err}</p>}
    </>
  );
}

function Verdict({ marketId, onDone }: { marketId: string; onDone: () => void }) {
  const [err, setErr] = useState("");
  async function settle(outcome: boolean) {
    const { error } = await backend().rpc("settle_market", { p_market: marketId, p_outcome: outcome });
    if (error) return setErr(error.message);
    onDone();
  }
  return (
    <>
      <h2>Your call</h2>
      <p className="lede">Betting is closed. You started this bet, so you say what happened. Once only.</p>
      <div className="settle">
        <button className="btn y" onClick={() => settle(true)}>It was Yes</button>
        <button className="btn n" onClick={() => settle(false)}>It was No</button>
      </div>
      {err && <p className="error" style={{ marginTop: 12 }}>{err}</p>}
    </>
  );
}

function Result({ mine, any }: { mine: number; any: boolean }) {
  return (
    <>
      <h2>{!any ? "You sat this one out" : mine > 0 ? "You called it!" : mine < 0 ? "Not this time" : "Even"}</h2>
      {any && <div className="prize"><p>Your result</p><strong className={mine >= 0 ? "plus" : "minus"}>{mine >= 0 ? "+" : ""}{fmt(mine)}</strong><p>coins</p></div>}
    </>
  );
}

// The one orchestrated moment: chips fly from the button into the knot.
function flyChips(from: HTMLElement | null, to: HTMLElement | null) {
  if (!from || !to || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const f = from.getBoundingClientRect(), k = (to.querySelector(".knot") ?? to).getBoundingClientRect();
  for (let i = 0; i < 5; i++) {
    const c = document.createElement("span");
    c.className = "coin fly"; c.textContent = "c";
    c.style.left = f.left + f.width / 2 + "px"; c.style.top = f.top + "px";
    document.body.appendChild(c);
    const dx = k.left - f.left - f.width / 2, dy = k.top - f.top;
    c.animate([
      { transform: "translate(0,0) scale(1)" },
      { transform: `translate(${dx / 2}px, ${dy / 2 - 120}px) scale(1.3)` },
      { transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 0.2 },
    ], { duration: 700 + i * 90, easing: "cubic-bezier(.4,0,.6,1)" }).onfinish = () => c.remove();
  }
}
