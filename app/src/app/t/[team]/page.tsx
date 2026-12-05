"use client";

// Team overview: the timeline of every bet, your own
// game in one sentence, the bets as a list by phase, what happened, and the hall of fame.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, Bar, Message, Screen, SignIn, Tug } from "@/components/ui";
import { backend } from "@/lib/backend";
import {
  ago, day, fmt, loadTeam, payout, phase, title, weekdayDate, yesPct,
  type Market, type TeamView,
} from "@/lib/data";
import { useSession, type User } from "@/lib/session";

export default function TeamPage() {
  const { team } = useParams<{ team: string }>();
  const s = useSession();
  if (s.state === "loading") return <Screen><Bar /><Message title="Loading..." /></Screen>;
  if (s.state === "out") return <Screen><Bar /><Message title="Sign in to see this team"><SignIn /></Message></Screen>;
  return <Team teamId={team} user={s.user} />;
}

function Team({ teamId, user }: { teamId: string; user: User }) {
  const [v, setV] = useState<TeamView | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"open" | "waiting" | "done">("open");
  const [adding, setAdding] = useState(false);
  const reload = useCallback(() => { loadTeam(teamId).then(setV, (e) => setErr(String(e.message ?? e))); }, [teamId]);
  useEffect(reload, [reload]);

  if (err) return <Screen><Bar user={user} /><Message title="Could not open this team"><p className="error">{err}</p></Message></Screen>;
  if (!v) return <Screen><Bar user={user} /><Message title="Loading..." /></Screen>;

  const me = v.standings.find((x) => x.user_id === user.id);
  const by = { open: [] as Market[], waiting: [] as Market[], done: [] as Market[] };
  for (const m of v.markets) by[phase(m)].push(m);
  const name = (id: string) => v.members.find((x) => x.user_id === id)?.display_name ?? "Someone";
  // Bets on settled markets are visible to the whole team, so the record is counted from them.
  const settled = new Set(v.markets.filter((m) => m.status === "settled").map((m) => m.id));
  const decided = (uid: string) => v.bets.filter((b) => b.user_id === uid && settled.has(b.market_id)).length;

  return (
    <Screen>
      <Bar user={user} team={v.team} balance={me?.balance} />
      <div className="ov-head">
        <div>
          <h1>{v.team.name}, {new Date().toLocaleDateString("en-US", { month: "long" })}</h1>
          <MyGame v={v} userId={user.id} />
          <Invite code={v.team.invite_code} />
        </div>
        <button className="btn" onClick={() => setAdding(!adding)}>{adding ? "Never mind" : "Start a bet"}</button>
      </div>
      {adding && <NewBet teamId={teamId} onDone={() => { setAdding(false); reload(); }} />}
      <Timeline v={v} userId={user.id} />

      <div className="ov-bottom">
        <div className="ov-main">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "open"} onClick={() => setTab("open")}>Open ({by.open.length})</button>
            <button role="tab" aria-selected={tab === "waiting"} onClick={() => setTab("waiting")}>Waiting for the verdict ({by.waiting.length})</button>
            <button role="tab" aria-selected={tab === "done"} onClick={() => setTab("done")}>Done ({by.done.length})</button>
          </div>
          {by[tab].length === 0 && <p className="muted" style={{ padding: "18px 0" }}>Nothing here yet.</p>}
          {by[tab].map((m) => <Row key={m.id} m={m} v={v} userId={user.id} />)}

          <h2 style={{ marginTop: 28 }}>What happened</h2>
          <Feed v={v} name={name} userId={user.id} />
        </div>
        <aside className="hof">
          <h2>Hall of fame</h2>
          <p className="sub">Everyone started with 1,000 coins. Titles are earned, not given.</p>
          <ol className="lb">
            {v.standings.map((x, i) => (
              <li key={x.user_id} className={x.user_id === user.id ? "me" : undefined}>
                <span className="pos">{i + 1}</span>
                <Avatar id={x.user_id} name={x.display_name} />
                <span className="name">{x.display_name}{x.user_id === user.id ? " (you)" : ""}<span className="title">{title(x, decided(x.user_id))}</span></span>
                <span className="coins"><span className="coin">c</span>{fmt(x.balance)}</span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </Screen>
  );
}

function MyGame({ v, userId }: { v: TeamView; userId: string }) {
  const mine = v.bets.filter((b) => b.user_id === userId);
  const open = v.markets.filter((m) => phase(m) === "open");
  const inOpen = open.filter((m) => mine.some((b) => b.market_id === m.id));
  const onTable = mine.filter((b) => inOpen.some((m) => m.id === b.market_id)).reduce((a, b) => a + b.amount, 0);
  // Net result per settled market: what came back minus what went in.
  const results = v.markets.filter((m) => m.status === "settled").map((m) => {
    const bs = mine.filter((b) => b.market_id === m.id);
    return { m, net: bs.reduce((a, b) => a + payout(b, m, v.pools.get(m.id)) - b.amount, 0), any: bs.length > 0 };
  }).filter((r) => r.any).sort((a, b) => b.net - a.net);
  const best = results[0], worst = results[results.length - 1];
  return (
    <p className="mygame">
      You are in <b>{inOpen.length} of {open.length}</b> open bets{onTable ? <> with <b>{fmt(onTable)} coins</b> on the table</> : null}.
      {best && best.net > 0 && <> Best call so far: {best.m.question} <span className="plus">+{fmt(best.net)}</span>.</>}
      {worst && worst.net < 0 && <> Worst: {worst.m.question} <span className="minus">{fmt(worst.net)}</span>.</>}
    </p>
  );
}

function Invite({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/join/${code}`;
  return (
    <p className="invite">
      Invite code <code>{code}</code>
      <button className="link" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>
        {copied ? "Link copied" : "Copy invite link"}
      </button>
    </p>
  );
}

function NewBet({ teamId, onDone }: { teamId: string; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [rules, setRules] = useState("");
  // Default deadline: a week from now, at 18:00 local time.
  const [closes, setCloses] = useState(() => {
    const d = new Date(Date.now() + 7 * 864e5); d.setHours(18, 0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { error } = await backend().from("markets").insert({
      team_id: teamId, question: q.trim(), rules: rules.trim() || null, closes_at: new Date(closes).toISOString(),
    });
    setBusy(false);
    if (error) return setErr(error.message);
    onDone();
  }

  return (
    <div className="sheet pad" style={{ marginTop: 20 }}>
      <form className="form" onSubmit={submit}>
        <label>The question, answered Yes or No
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Will we ship by Friday?" minLength={5} maxLength={200} required />
        </label>
        <label>How we find out <small>(optional, but it saves arguments)</small>
          <textarea value={rules} onChange={(e) => setRules(e.target.value)} rows={2} maxLength={300} placeholder="Yes if the release page shows 1.16 before Friday 18:00." />
        </label>
        <label>Betting closes
          <input type="datetime-local" value={closes} onChange={(e) => setCloses(e.target.value)} required />
          <small>After that you call the result. Until then nobody sees who bet on what.</small>
        </label>
        <button className="btn" disabled={busy}>Start the bet</button>
        {err && <p className="error">{err}</p>}
      </form>
    </div>
  );
}

function Timeline({ v, userId }: { v: TeamView; userId: string }) {
  // Read once per mount: render must stay pure, and the timeline does not need a ticking clock.
  const [now] = useState(Date.now);
  const times = v.markets.map((m) => new Date(m.closes_at).getTime());
  // The window always shows a week back and two weeks ahead, stretched to fit every bet.
  const start = Math.min(now - 7 * 864e5, ...times) - 864e5;
  const end = Math.max(now + 14 * 864e5, ...times) + 864e5;
  const pos = (t: number) => ((t - start) / (end - start)) * 100;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => start + f * (end - start));
  // On a narrow screen the timeline scrolls: start at Today so the bets ahead are in view.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sc = scroller.current, today = sc?.querySelector<HTMLElement>(".today");
    if (sc && today && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = today.offsetLeft - 60;
  }, []);
  return (
    <div className="tl-scroll" ref={scroller}>
      <div className="tl" aria-label={`Timeline of bets, ${day(start)} to ${day(end)}`}>
        <div className="past" style={{ width: `${pos(now)}%` }} />
        <div className="track" />
        {ticks.map((t, i) => (
          <span key={i}>
            <div className="tick" style={{ left: `${Math.min(99.8, i * 25)}%` }} />
            <div className="day" style={{ left: `${i === 0 ? 2 : i === 4 ? 97 : i * 25}%` }}>{day(t)}</div>
          </span>
        ))}
        <div className="today" style={{ left: `${pos(now)}%` }}><span>Today</span><i /></div>
        {v.markets.length === 0 && <p className="empty">No bets yet. Start the first one.</p>}
        {v.markets.map((m, i) => {
          const p = pos(new Date(m.closes_at).getTime());
          const cls = `flag ${i % 2 ? "down" : "up"}${p > 85 ? " end" : ""}${phase(m) === "done" ? " done" : ""}`;
          const box = <FlagBox m={m} v={v} userId={userId} />;
          return (
            <div key={m.id} className={cls} style={{ left: `${p}%` }}>
              {i % 2 ? <><div className="pin" /><div className="stem" />{box}</> : <>{box}<div className="stem" /><div className="pin" /></>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FlagBox({ m, v, userId }: { m: Market; v: TeamView; userId: string }) {
  const pool = v.pools.get(m.id);
  const mine = v.bets.filter((b) => b.market_id === m.id && b.user_id === userId);
  const href = `/t/${m.team_id}/m/${m.id}`;
  if (phase(m) === "done") {
    const net = mine.reduce((a, b) => a + payout(b, m, pool) - b.amount, 0);
    const res = m.status === "cancelled" ? "cancelled" : `${m.outcome ? "Yes" : "No"} won`;
    return (
      <Link className="box" href={href}>
        <h3>{m.question}</h3><p className="when">Closed {day(m.closes_at)}, {res}</p>
        {mine.length === 0 ? <span className="verdict skip">You sat it out</span>
          : <span className={`verdict ${net >= 0 ? "won" : "lost"}`}>You {net >= 0 ? "+" : ""}{fmt(net)}</span>}
      </Link>
    );
  }
  const yes = yesPct(pool);
  const stake = mine.length ? `You: ${fmt(mine.reduce((a, b) => a + b.amount, 0))} on ${mine[0].side ? "Yes" : "No"}` : "You have not bet";
  return (
    <Link className="box" href={href}>
      <h3>{m.question}</h3>
      <p className="when">{phase(m) === "open" ? `Ends ${weekdayDate(m.closes_at)}` : "Waiting for the verdict"}. {stake}</p>
      <Tug yes={yes} />
      <div className="score"><span className="y-t">Yes {yes}%</span><span className="n-t">No {100 - yes}%</span></div>
    </Link>
  );
}

function Row({ m, v, userId }: { m: Market; v: TeamView; userId: string }) {
  const pool = v.pools.get(m.id);
  const yes = yesPct(pool);
  const total = (pool?.yes_pool ?? 0) + (pool?.no_pool ?? 0);
  const mine = v.bets.filter((b) => b.market_id === m.id && b.user_id === userId);
  const ph = phase(m);
  let sticker = null;
  if (mine.length) sticker = <span className="sticker">You: {fmt(mine.reduce((a, b) => a + b.amount, 0))} on {mine[0].side ? "Yes" : "No"}</span>;
  else if (ph === "open" && total > 0 && Math.abs(yes - 50) <= 5) sticker = <span className="sticker hot">Neck and neck</span>;
  const when = ph === "open" ? `Ends ${weekdayDate(m.closes_at)}` : ph === "waiting" ? `Closed ${day(m.closes_at)}, waiting for the verdict`
    : m.status === "cancelled" ? "Cancelled" : `${m.outcome ? "Yes" : "No"} won`;
  return (
    <Link className="row" href={`/t/${m.team_id}/m/${m.id}`}>
      <div>
        <h3>{m.question}</h3>
        <p className="meta">{when}, {fmt(total)} coins on the table. {sticker}</p>
      </div>
      <div className="mini">
        <Tug yes={yes} />
        <div className="score"><span className="y-t">Yes {yes}%</span><span className="n-t">No {100 - yes}%</span></div>
      </div>
    </Link>
  );
}

// Built from what the database already holds: joins, new bets, verdicts. Nobody's side is
// told before betting closes.
function Feed({ v, name, userId }: { v: TeamView; name: (id: string) => string; userId: string }) {
  type Item = { at: string; who: string; text: React.ReactNode };
  const items: Item[] = [];
  for (const m of v.members) items.push({ at: m.created_at, who: m.user_id, text: <>{m.user_id === userId ? "You" : m.display_name} joined the team</> });
  for (const m of v.markets) {
    items.push({ at: m.created_at, who: m.created_by, text: <>{name(m.created_by)} started <span className="q">{m.question}</span></> });
    if (m.status === "settled" && m.settled_at) {
      const winners = [...new Set(v.bets.filter((b) => b.market_id === m.id && b.side === m.outcome).map((b) => name(b.user_id)))];
      items.push({
        at: m.settled_at, who: m.created_by,
        text: <>{name(m.created_by)} called it: <span className="q">{m.question}</span> is a {m.outcome ? "Yes" : "No"}.{" "}
          <span className="sec">{winners.length ? `${winners.join(", ")} saw it coming.` : "Nobody saw it coming."}</span></>,
      });
    }
  }
  items.sort((a, b) => b.at.localeCompare(a.at));
  return (
    <ul className="feed">
      {items.slice(0, 8).map((it, i) => (
        <li key={i}><Avatar id={it.who} name={name(it.who)} /><p>{it.text}</p><span className="ago">{ago(it.at)}</span></li>
      ))}
    </ul>
  );
}
