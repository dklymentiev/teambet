"use client";

// Home. Signed out: what Teambet is and a GitHub button. Signed in: your teams, start a team,
// or join one with a code. The SDK finishes a GitHub sign-in here (the redirect lands on "/"
// and goes on to the page that started it), so this page must always create the client.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bar, Message, Screen, SignIn } from "@/components/ui";
import { backend } from "@/lib/backend";
import type { Team } from "@/lib/data";
import { useSession } from "@/lib/session";

export default function Home() {
  const s = useSession();
  if (s.state === "loading") return <Screen><Bar /><Message title="Loading..." /></Screen>;
  if (s.state === "out") {
    return (
      <Screen>
        <Bar />
        <div className="hero">
          <h1>Bet play coins on what your team will do next</h1>
          <p>Will the release ship by Friday? Will we hit 10 signups? Everyone starts with 1,000 coins. Nobody loses real money, only pride.</p>
          <SignIn />
        </div>
      </Screen>
    );
  }
  return <Teams user={s.user} />;
}

function Teams({ user }: { user: { id: string; name: string; email: string } }) {
  const router = useRouter();
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const me = user.name.split(" ")[0] || "Player";

  useEffect(() => {
    backend().from("teams").select("*").order("created_at").then(({ data, error }) => {
      if (error) setErr(error.message); else setTeams(data as Team[]);
    });
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr("");
    const { data, error } = await backend().rpc("create_team", { p_name: name.trim(), p_display_name: me });
    setBusy(false);
    if (error) return setErr(error.message);
    router.push(`/t/${(data as Team).id}`); // create_team returns the new teams row
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim()) router.push(`/join/${encodeURIComponent(code.trim())}`);
  }

  return (
    <Screen>
      <Bar user={user} />
      <div className="pad">
        <h1 className="logo" style={{ fontSize: 46, fontWeight: 400 }}>Hi, {me}</h1>
        {teams && teams.length > 0 && (
          <div className="cards">
            {teams.map((t) => (
              <Link key={t.id} className="tcard" href={`/t/${t.id}`}>
                <h3>{t.name}</h3>
                <p className="muted">Open the team</p>
              </Link>
            ))}
          </div>
        )}
        {teams && teams.length === 0 && <p className="muted" style={{ marginTop: 10 }}>You are not in a team yet. Start one, or paste the code a teammate sent you.</p>}

        <div className="cards" style={{ marginTop: 28 }}>
          <form className="form" onSubmit={create}>
            <label>Start a team
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Product team" maxLength={60} required />
              <small>You get an invite link to send to the others.</small>
            </label>
            <button className="btn" disabled={busy || !name.trim()}>Start the team</button>
          </form>
          <form className="form" onSubmit={join}>
            <label>Join with a code
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="8 letters and digits" maxLength={20} />
              <small>Or just open the invite link.</small>
            </label>
            <button className="btn" disabled={!code.trim()}>Join</button>
          </form>
        </div>
        {err && <p className="error" style={{ marginTop: 12 }}>{err}</p>}
      </div>
    </Screen>
  );
}
