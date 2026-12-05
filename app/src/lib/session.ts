"use client";

import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";

export type User = { id: string; name: string; email: string };
export type SessionState = { state: "loading" } | { state: "out" } | { state: "in"; user: User };

// Reads the session once per page. A GitHub sign-in that just came back is exchanged by the
// client before getSession() answers, so this also covers the return from GitHub.
export function useSession(): SessionState {
  const [s, setS] = useState<SessionState>({ state: "loading" });
  useEffect(() => {
    backend().auth.getSession().then(({ data }) => {
      const u = data?.session?.user;
      setS(u ? { state: "in", user: { id: u.id, name: u.name ?? "", email: u.email ?? "" } } : { state: "out" });
    });
  }, []);
  return s;
}

// Sends the person to GitHub and back to the page they were on.
export async function signInWithGitHub(returnTo = window.location.href) {
  const { data, error } = await backend().auth.signIn.social({ provider: "github", callbackURL: returnTo });
  if (error) throw new Error(error.message);
  if (data?.url) window.location.href = data.url;
}

export async function signOut() {
  await backend().auth.signOut();
  window.location.href = "/";
}
