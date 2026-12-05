// End-to-end tests of Teambet against a deployed environment: every button on every page,
// driven in a real browser as three fresh users, plus layout checks on desktop and phone.
//
// Users sign up by email through the SDK in Node (the app itself offers only GitHub, which a
// test cannot complete); the session the SDK writes is put into the browser's localStorage,
// which is exactly where the app keeps it after a GitHub sign-in.
//
// Run: TB_BACKEND_URL=.. TB_PUBLISHABLE_KEY=.. TB_SITE=.. CHROME=.. TB_SHOTS=dir node --test teambet.test.mjs
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { after, before, test } from "node:test";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { chromium } from "playwright-core";

const { TB_BACKEND_URL, TB_PUBLISHABLE_KEY, TB_SITE, CHROME } = process.env;
const SHOTS = process.env.TB_SHOTS ?? "shots";
mkdirSync(SHOTS, { recursive: true });
// run.sh passes the run tag so it can delete exactly this run's users and team afterwards.
const RUN = process.env.TB_RUN ?? randomBytes(3).toString("hex");
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

let browser;
const consoleErrors = [];
const S = {}; // shared state across the ordered tests: users, team, markets

// ---------- helpers ----------

async function newUser(name) {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  const sdk = createClient(TB_BACKEND_URL, TB_PUBLISHABLE_KEY, { auth: { authMode: "token", sessionStore: store } });
  const email = `teambet-e2e-${RUN}-${name.toLowerCase()}@example.com`;
  const password = randomBytes(18).toString("base64url");
  let r = await sdk.auth.signUp.email({ email, password, name: `${name} Tester` });
  assert.equal(r.error, null, `signUp ${name}`);
  r = await sdk.auth.signIn.email({ email, password });
  assert.equal(r.error, null, `signIn ${name}`);
  return { name, email, sdk, entries: [...mem.entries()] };
}

// expectRefusal: the test makes the backend say no on purpose (a bad invite code), so the
// browser's "Failed to load resource: 400" line on that page is expected, not an app error.
async function open(user, viewport = DESKTOP, { expectRefusal = false } = {}) {
  const ctx = await browser.newContext({ viewport, isMobile: viewport === PHONE, hasTouch: viewport === PHONE });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: TB_SITE });
  if (user) await ctx.addInitScript((e) => { for (const [k, v] of e) localStorage.setItem(k, v); }, user.entries);
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() !== "error" || !page.url().startsWith(TB_SITE)) return;
    if (expectRefusal && /Failed to load resource: .* 400/.test(m.text())) return;
    consoleErrors.push(`${page.url()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`${page.url()}: ${e.message}`));
  return page;
}

async function go(page, path) {
  await page.goto(TB_SITE + path, { waitUntil: "networkidle" });
  await page.waitForFunction(() => !document.body.innerText.includes("Loading..."), null, { timeout: 15000 });
}

// Next 16 keeps the previous route in the DOM, hidden, after a client-side navigation (so Back
// is instant). CSS locators must take the visible copy; role locators skip hidden ones already.
const shown = (page, css, opts) => page.locator(css, opts).filter({ visible: true });
const purse = async (page) => Number((await shown(page, ".bar .purse").innerText()).replace(/[^0-9]/g, ""));
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const btn = (page, name) => page.getByRole("button", { name, exact: true });

// A deadline 60..120 s ahead: the datetime-local value in the browser's own time zone, and the
// same moment as epoch ms (Node may run in another zone, so it must not parse the value).
const soon = (page) => page.evaluate(() => {
  const d = new Date(Date.now() + 120000); d.setSeconds(0, 0);
  return { value: new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16), at: d.getTime() };
});

before(async () => {
  for (const v of ["TB_BACKEND_URL", "TB_PUBLISHABLE_KEY", "TB_SITE", "CHROME"]) assert.ok(process.env[v], `${v} is set`);
  browser = await chromium.launch({ executablePath: CHROME });
  [S.a, S.b, S.c] = await Promise.all([newUser("Alice"), newUser("Bob"), newUser("Cara")]);
});
after(async () => { await browser?.close(); });

// ---------- signed out ----------

test("signed out: home pitches the game and the GitHub button goes to GitHub", async () => {
  const page = await open(null);
  await go(page, "/");
  await page.getByRole("heading", { name: "Bet play coins on what your team will do next" }).waitFor();
  await Promise.all([page.waitForURL(/github\.com\/login/, { timeout: 20000 }), btn(page, "Sign in with GitHub").click()]);
  await page.context().close();
});

test("signed out: an invite link asks to sign in to join", async () => {
  const page = await open(null);
  await go(page, "/join/whatever1");
  await page.getByRole("heading", { name: "You are invited to a Teambet team" }).waitFor();
  await btn(page, "Sign in with GitHub to join").waitFor();
  await page.context().close();
});

// ---------- teams ----------

test("home: Start the team is disabled until a name is typed, then creates the team", async () => {
  const page = await open(S.a);
  await go(page, "/");
  await page.getByRole("heading", { name: "Hi, Alice" }).waitFor();
  await page.getByText("You are not in a team yet").waitFor();
  assert.equal(await btn(page, "Start the team").isDisabled(), true);
  assert.equal(await btn(page, "Join").isDisabled(), true);
  S.teamName = `E2E team ${RUN}`;
  await page.getByLabel("Start a team").fill(S.teamName);
  await Promise.all([page.waitForURL(/\/t\/[0-9a-f-]{36}$/), btn(page, "Start the team").click()]);
  S.teamId = page.url().split("/t/")[1];
  await page.waitForFunction(() => !document.body.innerText.includes("Loading..."));
  const month = new Date().toLocaleDateString("en-US", { month: "long" });
  await page.getByRole("heading", { name: `${S.teamName}, ${month}` }).waitFor();
  assert.equal(await purse(page), 1000);
  S.invite = (await shown(page, ".invite code").innerText()).trim();
  assert.match(S.invite, /^[0-9a-f]{8}$/);
  await page.getByText("No bets yet. Start the first one.").waitFor();
  await page.getByText("You joined the team").waitFor();
  for (const t of ["Open (0)", "Waiting for the verdict (0)", "Done (0)"]) await page.getByRole("tab", { name: t }).waitFor();
  S.pageA = page;
});

test("team: Copy invite link puts the join link on the clipboard", async () => {
  const page = S.pageA;
  await btn(page, "Copy invite link").click();
  await btn(page, "Link copied").waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${TB_SITE}/join/${S.invite}`);
});

test("team: Start a bet opens the form, Never mind closes it", async () => {
  const page = S.pageA;
  await btn(page, "Start a bet").click();
  await page.getByLabel("The question, answered Yes or No").waitFor();
  await btn(page, "Never mind").click();
  assert.equal(await page.getByLabel("The question, answered Yes or No").count(), 0);
});

test("team: a too-short question is refused, a good one appears on the timeline, list and feed", async () => {
  const page = S.pageA;
  await btn(page, "Start a bet").click();
  await page.getByLabel("The question, answered Yes or No").fill("Yes?");
  await btn(page, "Start the bet").click();
  assert.equal(await page.getByLabel("The question, answered Yes or No").count(), 1, "form stays open");
  S.q1 = "Will the release ship by Friday?";
  await page.getByLabel("The question, answered Yes or No").fill(S.q1);
  await page.getByLabel(/How we find out/).fill("Yes if the release page shows it before Friday 18:00.");
  await btn(page, "Start the bet").click();
  await page.getByRole("tab", { name: "Open (1)" }).waitFor();
  await shown(page, ".flag .box h3", { hasText: S.q1 }).waitFor();
  await shown(page, ".row h3", { hasText: S.q1 }).waitFor();
  await shown(page, ".feed", { hasText: `Alice started ${S.q1}` }).waitFor();
  assert.equal(await page.getByLabel("The question, answered Yes or No").count(), 0, "form closes after success");
});

test("join: the invite link joins Bob; the Join form on home joins Cara; a bad code says so", async () => {
  const pb = await open(S.b);
  await go(pb, `/join/${S.invite}`);
  await pb.waitForURL(new RegExp(`/t/${S.teamId}$`));
  await pb.getByRole("heading", { name: new RegExp(S.teamName) }).waitFor();
  S.pageB = pb;

  const pc = await open(S.c);
  await go(pc, "/");
  await pc.getByLabel("Join with a code").fill(S.invite);
  await btn(pc, "Join").click();
  await pc.waitForURL(new RegExp(`/t/${S.teamId}$`));
  await shown(pc, ".lb li").nth(2).waitFor();
  assert.equal(await shown(pc, ".lb li").count(), 3, "three players in the hall of fame");
  S.pageC = pc;

  const bad = await open(S.c, DESKTOP, { expectRefusal: true });
  await go(bad, "/join/nope0000");
  await bad.getByRole("heading", { name: "This invite did not work" }).waitFor();
  await bad.context().close();
});

test("home: teams you are in are listed and open the team", async () => {
  const page = await open(S.b);
  await go(page, "/");
  await page.getByRole("link", { name: new RegExp(S.teamName) }).click();
  await page.waitForURL(new RegExp(`/t/${S.teamId}$`));
  await page.context().close();
});

// ---------- the bet slip ----------

test("team: the row opens the bet page", async () => {
  const page = S.pageA;
  await shown(page, ".row", { hasText: S.q1 }).click();
  await page.waitForURL(/\/m\/[0-9a-f-]{36}$/);
  S.m1 = page.url().split("/m/")[1];
  await page.getByRole("heading", { name: S.q1 }).waitFor();
  await page.getByText("Yes if the release page shows it before Friday 18:00. Alice calls it.").waitFor();
  await page.getByText(/Who bet what is a secret until/).waitFor();
});

test("slip: side buttons, chips, All in, Start over, clamping and the prize preview", async () => {
  const page = S.pageA;
  const amount = page.getByLabel("Coins to bet");
  assert.equal(await btn(page, "Yes").getAttribute("aria-pressed"), "true");
  await btn(page, "No").click();
  assert.equal(await btn(page, "No").getAttribute("aria-pressed"), "true");
  assert.equal(await btn(page, "Yes").getAttribute("aria-pressed"), "false");
  await btn(page, "Yes").click();

  await btn(page, "Start over").click();
  assert.equal(await amount.inputValue(), "0");
  await btn(page, "Throw in some chips first").waitFor();
  assert.equal(await btn(page, "Throw in some chips first").isDisabled(), true);

  for (const c of ["10", "50", "100"]) await btn(page, c).click();
  assert.equal(await amount.inputValue(), "160");
  await btn(page, "Bet 160 on Yes").waitFor();
  await btn(page, "All in").click();
  assert.equal(await amount.inputValue(), "1000");
  await amount.fill("5000");
  await btn(page, "Bet 1,000 on Yes").waitFor(); // never more than the purse

  await amount.fill("100");
  // Empty pot: you only get your own coins back.
  assert.equal(await shown(page, ".prize strong").innerText(), "100");
  await shown(page, ".prize", { hasText: "1.0x" }).waitFor();
});

test("slip: Bet 100 on Yes moves coins, the pool and the knot", async () => {
  const page = S.pageA;
  await btn(page, "Bet 100 on Yes").click();
  await page.getByRole("status").getByText("You joined Team Yes with 100 coins. 900 left in your pocket.").waitFor();
  // The header refreshes with the team data a moment after the toast.
  await shown(page, ".bar .purse").filter({ hasText: "900" }).waitFor();
  await shown(page, ".arena", { hasText: "100 coins" }).waitFor();
  await page.getByText("1 player in").waitFor();
  assert.equal(await page.getByLabel("Coins to bet").inputValue(), "0");
});

test("secret: Bob sees how hard Yes pulls but not who bet; his prize preview is right", async () => {
  const page = S.pageB;
  await go(page, `/t/${S.teamId}/m/${S.m1}`);
  await page.getByText(/Who bet what is a secret/).waitFor();
  assert.equal(await page.getByLabel("All bets").count(), 0, "no list of bets while open");
  assert.equal(await page.getByText("Alice 100").count(), 0);
  await btn(page, "No").click();
  await page.getByLabel("Coins to bet").fill("300");
  // No wins: 300 / 300 of a 400 pot.
  assert.equal(await shown(page, ".prize strong").innerText(), "400");
  await shown(page, ".prize", { hasText: "1.3x" }).waitFor();
  await btn(page, "Bet 300 on No").click();
  await page.getByRole("status").getByText("You joined Team No with 300 coins. 700 left in your pocket.").waitFor();
  await shown(page, ".pull", { hasText: "25%" }).waitFor();
  await page.getByText("2 players in").waitFor();
});

test("database: a member cannot read someone else's open bet, nor bet more than they have", async () => {
  const { data } = await S.b.sdk.from("bets").select("*").eq("market_id", S.m1);
  assert.equal(data.length, 1, "Bob sees only his own bet");
  assert.equal(data[0].amount, 300);
  const r = await S.c.sdk.rpc("place_bet", { p_market: S.m1, p_side: true, p_amount: 1001 });
  assert.ok(r.error, "a 1,001 bet with 1,000 coins is refused");
});

// ---------- closing and the verdict ----------

test("verdict: a bet that closes is called by its author once, and pays out", { timeout: 240000 }, async () => {
  const pa = S.pageA, pb = S.pageB, pc = S.pageC;
  await go(pa, `/t/${S.teamId}`);
  await btn(pa, "Start a bet").click();
  S.q2 = "Will the coffee machine be fixed by lunch?";
  await pa.getByLabel("The question, answered Yes or No").fill(S.q2);
  const closes = await soon(pa);
  await pa.getByLabel("Betting closes").fill(closes.value);
  await btn(pa, "Start the bet").click();
  await shown(pa, ".row", { hasText: S.q2 }).click();
  await pa.waitForURL(/\/m\//);
  S.m2 = pa.url().split("/m/")[1];
  await pa.getByLabel("Coins to bet").fill("100");
  await btn(pa, "Bet 100 on Yes").click();
  await pa.getByRole("status").waitFor();

  await go(pb, `/t/${S.teamId}/m/${S.m2}`);
  await btn(pb, "No").click();
  await pb.getByLabel("Coins to bet").fill("100");
  await btn(pb, "Bet 100 on No").click();
  await pb.getByRole("status").waitFor();

  // Wait out the deadline (60..120 s).
  const wait = closes.at - Date.now() + 3000;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  await go(pb, `/t/${S.teamId}/m/${S.m2}`);
  await pb.screenshot({ path: `${SHOTS}/verdict-bob-after-deadline.jpg`, type: "jpeg", quality: 70, fullPage: true });
  await pb.getByRole("heading", { name: "Betting is closed" }).waitFor();
  await pb.getByText("Betting closed, waiting for the verdict").waitFor();
  assert.equal(await btn(pb, "It was Yes").count(), 0, "only the author calls it");
  await pb.getByLabel("All bets").getByText("Alice").waitFor(); // bets revealed after the deadline

  await go(pa, `/t/${S.teamId}`);
  await pa.getByRole("tab", { name: "Waiting for the verdict (1)" }).click();
  await shown(pa, ".row", { hasText: S.q2 }).click();
  await pa.getByRole("heading", { name: "Your call" }).waitFor();
  await btn(pa, "It was Yes").click();
  await pa.getByText("Done: Yes won").waitFor();
  await pa.getByRole("heading", { name: "You called it!" }).waitFor();
  await shown(pa, ".prize strong", { hasText: "+100" }).waitFor();
  assert.equal(await btn(pa, "It was Yes").count(), 0, "called once");
  const again = await S.a.sdk.rpc("settle_market", { p_market: S.m2, p_outcome: false });
  assert.ok(again.error, "a second verdict is refused by the database");

  await go(pb, `/t/${S.teamId}/m/${S.m2}`);
  await pb.getByRole("heading", { name: "Not this time" }).waitFor();
  await go(pc, `/t/${S.teamId}/m/${S.m2}`);
  await pc.getByRole("heading", { name: "You sat this one out" }).waitFor();
});

test("team after the verdict: balances, earned titles, Done tab, feed, timeline verdicts", async () => {
  const page = S.pageA;
  await go(page, `/t/${S.teamId}`);
  // Alice 1000 -100 -100 +200, Bob 1000 -300 -100, Cara untouched.
  assert.equal(await purse(page), 1000);
  const rows = await shown(page, ".lb li").allInnerTexts();
  const row = (n) => rows.find((r) => r.includes(n)) ?? "";
  assert.match(row("Alice"), /Sharp eye, 1 of 1 right[\s\S]*1,000/);
  assert.match(row("Bob"), /Coin flipper, 0 of 1 right[\s\S]*600/);
  assert.match(row("Cara"), /Watching from the bench[\s\S]*1,000/);
  await shown(page, ".feed", { hasText: `Alice called it: ${S.q2} is a Yes.` }).waitFor();
  await shown(page, ".feed", { hasText: "Alice saw it coming." }).waitFor();
  await shown(page, ".flag.done", { hasText: "You +100" }).waitFor();
  await page.getByRole("tab", { name: "Done (1)" }).click();
  await shown(page, ".row", { hasText: S.q2 }).waitFor();
  await page.getByRole("tab", { name: "Open (1)" }).click();
  await shown(page, ".row", { hasText: S.q1 }).waitFor();
  await shown(page, ".mygame", { hasText: "Best call so far" }).waitFor();
});

// ---------- navigation ----------

test("navigation: the team pill, the logo and Sign out", async () => {
  const page = S.pageC;
  await go(page, `/t/${S.teamId}/m/${S.m1}`);
  await shown(page, ".bar .team-pill").click();
  await page.waitForURL(new RegExp(`/t/${S.teamId}$`));
  await shown(page, ".bar .logo").click();
  await page.waitForURL(`${TB_SITE}/`);
  await page.getByRole("heading", { name: "Hi, Cara" }).waitFor();
  await btn(page, "Sign out").click();
  await page.getByRole("heading", { name: "Bet play coins on what your team will do next" }).waitFor({ timeout: 15000 });
});

test("outsider: a signed-in stranger cannot open the team", async () => {
  const stranger = await newUser("Stranger");
  const page = await open(stranger);
  await go(page, `/t/${S.teamId}`);
  await page.getByRole("heading", { name: "Could not open this team" }).waitFor();
  await page.context().close();
});

// ---------- link preview ----------

test("share card: a crawler with no session gets the title and a 1200x630 PNG", async () => {
  const html = await (await fetch(`${TB_SITE}/t/${S.teamId}/m/${S.m1}`, { headers: { "user-agent": "Slackbot-LinkExpanding 1.0" } })).text();
  assert.match(html, new RegExp(reEscape(`<meta property="og:title" content="${S.q1} | ${S.teamName} on Teambet"`)));
  const img = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  assert.ok(img?.startsWith(TB_SITE), `absolute og:image on this site: ${img}`);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);
  const r = await fetch(img);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/png");
  const buf = Buffer.from(await r.arrayBuffer());
  assert.equal(buf.readUInt32BE(16), 1200);
  assert.equal(buf.readUInt32BE(20), 630);
  const page = await open(null);
  await page.goto(img);
  await page.screenshot({ path: `${SHOTS}/card.jpg`, type: "jpeg", quality: 70 });
  await page.context().close();
});

test("share card: anon may read the card and nothing else", async () => {
  const anon = createClient(TB_BACKEND_URL, TB_PUBLISHABLE_KEY, { auth: { authMode: "token", sessionStore: "memory" } });
  const t = await anon.from("teams").select("*");
  assert.ok(t.error || t.data.length === 0, "teams hidden from anon");
  const b = await anon.from("bets").select("*");
  assert.ok(b.error || b.data.length === 0, "bets hidden from anon");
  const c = await anon.rpc("market_card", { p_market: S.m1 });
  assert.equal(c.error, null);
  assert.deepEqual(Object.keys(c.data[0]).sort(), ["closes_at", "no_pool", "outcome", "question", "status", "team_name", "yes_pool"]);
});

// ---------- how it looks ----------

test("layout: every page on desktop and phone, no sideways scroll, one-line header, fonts loaded", async () => {
  const pages = [
    ["signed-out", null, "/"],
    ["home", S.a, "/"],
    ["team", S.a, `/t/${S.teamId}`],
    ["bet-open", S.b, `/t/${S.teamId}/m/${S.m1}`],
    ["bet-done", S.a, `/t/${S.teamId}/m/${S.m2}`],
    ["join-signed-out", null, `/join/${S.invite}`],
  ];
  const problems = [];
  for (const [vpName, vp] of [["desktop", DESKTOP], ["phone", PHONE]]) {
    for (const [name, user, path] of pages) {
      const page = await open(user, vp);
      await go(page, path);
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const bar = document.querySelector(".bar");
        const kids = bar ? [...bar.children].filter((e) => e.offsetParent) : [];
        return {
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          barHeight: bar?.getBoundingClientRect().height ?? 0,
          // An item of the header taller than 48px has wrapped onto a second line.
          wrapped: kids.filter((e) => e.getBoundingClientRect().height > 48).map((e) => e.className || e.tagName),
          fun: document.fonts.check('30px "Bagel Fat One"') || [...document.fonts].some((f) => /Bagel/i.test(f.family) && f.status === "loaded"),
          text: [...document.fonts].some((f) => /Figtree/i.test(f.family) && f.status === "loaded"),
          brokenImages: [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).length,
        };
      });
      if (m.overflow > 0) problems.push(`${vpName} ${name}: scrolls sideways by ${m.overflow}px`);
      if (m.barHeight > 80 || m.wrapped.length) problems.push(`${vpName} ${name}: header ${m.barHeight}px tall, wrapped: ${m.wrapped.join(", ")}`);
      if (!m.fun || !m.text) problems.push(`${vpName} ${name}: fonts not loaded (Bagel ${m.fun}, Figtree ${m.text})`);
      if (m.brokenImages) problems.push(`${vpName} ${name}: ${m.brokenImages} broken images`);
      await page.screenshot({ path: `${SHOTS}/${vpName}-${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
      await page.context().close();
    }
  }
  assert.deepEqual(problems, []);
});

test("no errors in the browser console on any page", () => {
  assert.deepEqual(consoleErrors, []);
});
