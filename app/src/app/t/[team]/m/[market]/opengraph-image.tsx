// The share card (1200x630): what a chat or social network shows when
// someone pastes the link to a bet. Drawn with next/og from the same colours as the app.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { loadCard } from "@/lib/card";

export const alt = "A Teambet bet: who is right, Yes or No?";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = { ink: "#000", paper: "#fff", muted: "#4E5566", yes: "#2F5BFF", yesSoft: "#C9D6FF", noText: "#C25A00", noSoft: "#FFE0C2", knot: "#FF3D6E", gold: "#FFC93C", rope: "#A0743F" };

// Static WOFF files in assets/: next/og (satori) cannot read WOFF2 or variable fonts.
const font = (f: string) => readFile(join(process.cwd(), "assets", f));

export default async function Image({ params }: { params: Promise<{ market: string }> }) {
  const { market } = await params;
  const [card, bagel, f600, f800] = await Promise.all([
    loadCard(market), font("BagelFatOne.woff"), font("Figtree-600.woff"), font("Figtree-800.woff"),
  ]);
  const total = (card?.yes_pool ?? 0) + (card?.no_pool ?? 0);
  const yes = total ? Math.round(((card?.yes_pool ?? 0) / total) * 100) : 50;
  const knot = Math.min(96, Math.max(4, 100 - yes));
  const q = card?.question ?? "Bet play coins with your team on what happens next";
  const verdict = card?.status === "settled" ? `${card.outcome ? "Yes" : "No"} won` : card?.status === "cancelled" ? "Called off" : "Who is right?";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#EEF3FF", padding: 24, fontFamily: "Figtree" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.paper, border: `4px solid ${C.ink}`, borderRadius: 36, padding: "44px 56px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 26, fontWeight: 600, color: C.muted }}>
            <span>{card ? `${card.team_name} is arguing about` : "Teambet"}</span>
            <span style={{ fontFamily: "Bagel", fontSize: 40, color: C.ink }}>Teambet</span>
          </div>
          <div style={{ display: "flex", fontFamily: "Bagel", fontSize: q.length > 60 ? 64 : 80, lineHeight: 1.02, maxWidth: 1000 }}>{q}</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {/* Tug of war: the side with more coins pulls the knot toward itself. */}
            <div style={{ display: "flex", position: "relative", height: 72 }}>
              <div style={{ display: "flex", flex: 1, border: `3px solid ${C.ink}`, borderRadius: 999, overflow: "hidden" }}>
                <div style={{ flex: 1, background: C.yesSoft }} />
                <div style={{ flex: 1, background: C.noSoft }} />
              </div>
              <div style={{ position: "absolute", left: "4%", right: "4%", top: 30, height: 12, borderRadius: 6, background: C.rope }} />
              <div style={{ position: "absolute", left: "50%", top: -6, bottom: -6, borderLeft: `3px dashed ${C.ink}` }} />
              <div style={{ position: "absolute", left: `${knot}%`, top: 13, width: 46, height: 46, marginLeft: -23, borderRadius: 999, background: C.knot, border: `3px solid ${C.ink}` }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, fontSize: 26, fontWeight: 800 }}>
              <span style={{ display: "flex", gap: 10 }}><span style={{ color: C.yes }}>Yes {yes}%</span> vs <span style={{ color: C.noText }}>No {100 - yes}%</span></span>
              <span style={{ background: C.gold, border: `3px solid ${C.ink}`, borderRadius: 16, padding: "6px 18px", transform: "rotate(-2deg)" }}>{verdict}</span>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Bagel", data: bagel, weight: 400 },
        { name: "Figtree", data: f600, weight: 600 },
        { name: "Figtree", data: f800, weight: 800 },
      ],
    },
  );
}
