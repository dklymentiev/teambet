"use client";

// Invite link: /join/<code>. Signed out, it asks to sign in and comes back here; signed in,
// it joins with the first name as the display name and opens the team.
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bar, Message, Screen, SignIn } from "@/components/ui";
import { backend } from "@/lib/backend";
import { useSession } from "@/lib/session";

export default function Join() {
  const { code } = useParams<{ code: string }>();
  const s = useSession();
  const router = useRouter();
  const [err, setErr] = useState("");

  useEffect(() => {
    if (s.state !== "in") return;
    const name = s.user.name.split(" ")[0] || "Player";
    backend().rpc("join_team", { p_invite_code: decodeURIComponent(code), p_display_name: name })
      .then(({ data, error }) => (error ? setErr(error.message) : router.replace(`/t/${data}`)));
  }, [s, code, router]);

  return (
    <Screen>
      <Bar user={s.state === "in" ? s.user : undefined} />
      {s.state === "out" && (
        <Message title="You are invited to a Teambet team">
          <p className="muted">Sign in to join. Everyone starts with 1,000 play coins.</p>
          <SignIn text="Sign in with GitHub to join" />
        </Message>
      )}
      {s.state !== "out" && !err && <Message title="Joining..." />}
      {err && <Message title="This invite did not work"><p className="error">{err}</p></Message>}
    </Screen>
  );
}
