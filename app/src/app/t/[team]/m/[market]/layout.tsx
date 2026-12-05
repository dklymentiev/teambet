// Title and absolute link base for a shared bet. The app has no build-time variable with its
// own address (preview and production differ), so the base comes from the request's host:
// a link preview needs og:image as an absolute URL.
import type { Metadata } from "next";
import { headers } from "next/headers";
import { loadCard } from "@/lib/card";

export async function generateMetadata({ params }: { params: Promise<{ market: string }> }): Promise<Metadata> {
  const [{ market }, h] = await Promise.all([params, headers()]);
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const card = await loadCard(market);
  const title = card ? `${card.question} | ${card.team_name} on Teambet` : "Teambet";
  return {
    metadataBase: host ? new URL(`https://${host}`) : undefined,
    title,
    openGraph: { title, description: "Pick a side with play coins. Nobody loses real money, only pride." },
    twitter: { card: "summary_large_image", title },
  };
}

export default function MarketLayout({ children }: { children: React.ReactNode }) {
  return children;
}
