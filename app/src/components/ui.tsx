"use client";

import Link from "next/link";
import { colour, fmt } from "@/lib/data";
import { signInWithGitHub, signOut, type User } from "@/lib/session";

export function Logo() {
  return (
    <Link href="/" className="logo"><span>Team</span>bet</Link>
  );
}

export function Avatar({ id, name, size }: { id: string; name: string; size?: number }) {
  const style = { background: colour(id), ...(size ? { width: size, height: size, fontSize: size / 2.4 } : {}) };
  return <span className="avatar" style={style} aria-label={name}>{(name || "?").slice(0, 1).toUpperCase()}</span>;
}

export function Bar({ user, team, balance }: { user?: User; team?: { id: string; name: string }; balance?: number }) {
  return (
    <header className="bar">
      <Logo />
      {team && <Link className="team-pill" href={`/t/${team.id}`}>{team.name}</Link>}
      <span className="spacer" />
      {balance !== undefined && <span className="purse"><span className="coin">c</span>{fmt(balance)}</span>}
      {user && <Avatar id={user.id} name={user.name} />}
      {user && <button className="link" onClick={signOut}>Sign out</button>}
    </header>
  );
}

// The knot sits where the pool pulls it: Yes pulls left, No pulls right.
export function Tug({ yes, label }: { yes: number; label?: string }) {
  return (
    <div className="tug" role="img" aria-label={label ?? `Yes ${yes}%, No ${100 - yes}%`}>
      <div className="field"><div className="ys" /><div className="ns" /></div>
      <div className="mid" /><div className="rope" />
      {/* Clamped to the rope's ends (4%..96%), so a one-sided pot does not push the knot off the field. */}
      <div className="knot" style={{ left: `${Math.min(96, Math.max(4, 100 - yes))}%` }} />
    </div>
  );
}

export function SignIn({ text = "Sign in with GitHub" }: { text?: string }) {
  return <button className="btn dark" onClick={() => signInWithGitHub()}>{text}</button>;
}

export function Screen({ children }: { children: React.ReactNode }) {
  return <section className="screen">{children}</section>;
}

export function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="hero">
      <h1 style={{ fontSize: 44 }}>{title}</h1>
      {children}
    </div>
  );
}
