import type { Metadata } from "next";
import { Bagel_Fat_One, Figtree } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";

const fun = Bagel_Fat_One({ variable: "--font-fun", weight: "400", subsets: ["latin"] });
const text = Figtree({ variable: "--font-text", weight: ["400", "600", "800"], subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Teambet",
  description: "Bet play coins with your team on what happens next. Nobody loses real money, only pride.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fun.variable} ${text.variable}`}>
      {/* Every screen is a client page that reads the URL (useParams). With cacheComponents on,
          Next.js refuses to prerender that outside a Suspense boundary, so one boundary here
          lets the static shell build and the page fill in at runtime. */}
      <body><Suspense>{children}</Suspense></body>
    </html>
  );
}
