// End-to-end check of Teambet's database rules against a deployed backend.
// Three fresh users: A (team author), B (member), C (outsider). Every expectation is a
// rule from the migration; the script exits non-zero on the first broken one.
// Run from this folder after npm ci: TB_BACKEND_URL=.. TB_PUBLISHABLE_KEY=.. node rules.mjs
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { randomBytes } from 'node:crypto'

const URL = process.env.TB_BACKEND_URL
const KEY = process.env.TB_PUBLISHABLE_KEY
if (!URL || !KEY) throw new Error('TB_BACKEND_URL and TB_PUBLISHABLE_KEY are required')

const run = randomBytes(3).toString('hex')
let failures = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '[OK]   ' : '[FAIL] '} ${name}${detail ? '  -- ' + detail : ''}`)
  if (!ok) failures++
}

async function user(tag) {
  const c = createClient(URL, KEY)
  const email = `teambet-test-${tag}-${run}@example.com`
  const password = randomBytes(18).toString('base64url')
  const { error } = await c.auth.signUp.email({ email, password, name: `Tester ${tag}` })
  if (error) throw new Error(`sign-up ${tag}: ${error.message ?? JSON.stringify(error)}`)
  const s = await c.auth.signIn.email({ email, password })
  if (s.error) throw new Error(`sign-in ${tag}: ${s.error.message ?? JSON.stringify(s.error)}`)
  return c
}

const A = await user('a'), B = await user('b'), C = await user('c')
console.log(`users signed up (run ${run})`)

// Teams
const t = await A.rpc('create_team', { p_name: `Test team ${run}`, p_display_name: 'Alice' })
check('A creates a team', !t.error && t.data?.invite_code, t.error?.message)
const team = t.data
const bTeamsBefore = await B.from('teams').select('*')
check('B cannot see the team before joining', !bTeamsBefore.error && bTeamsBefore.data.length === 0,
  bTeamsBefore.error?.message ?? `${bTeamsBefore.data?.length} rows`)
const j = await B.rpc('join_team', { p_invite_code: team.invite_code, p_display_name: 'Bob' })
check('B joins with the invite code', !j.error && j.data === team.id, j.error?.message)
const bTeams = await B.from('teams').select('*')
check('B sees the team after joining', bTeams.data?.length === 1)

// Market
const closes = new Date(Date.now() + 10 * 60 * 1000).toISOString()
const m = await A.from('markets').insert({ team_id: team.id, question: 'Will the deploy finish today?', closes_at: closes }).select().single()
check('A asks a question (direct insert)', !m.error && m.data?.id, m.error?.message)
const market = m.data
const cMarket = await C.from('markets').insert({ team_id: team.id, question: 'Outsider question here', closes_at: closes })
check('outsider C cannot add a question', !!cMarket.error, cMarket.error?.message ?? 'insert went through')

// Bets
const a1 = await A.rpc('place_bet', { p_market: market.id, p_side: true, p_amount: 100 })
check('A bets 100 on YES', !a1.error && a1.data === 900, a1.error?.message ?? `balance ${a1.data}`)
const b1 = await B.rpc('place_bet', { p_market: market.id, p_side: false, p_amount: 300 })
check('B bets 300 on NO', !b1.error && b1.data === 700, b1.error?.message ?? `balance ${b1.data}`)
const b2 = await B.rpc('place_bet', { p_market: market.id, p_side: false, p_amount: 1000 })
check('B cannot bet more than the balance', !!b2.error, b2.error?.message ?? 'bet went through')
const c1 = await C.rpc('place_bet', { p_market: market.id, p_side: true, p_amount: 10 })
check('outsider C cannot bet', !!c1.error, c1.error?.message ?? 'bet went through')
const direct = await B.from('bets').insert({ market_id: market.id, user_id: 'x', side: true, amount: 5 })
check('direct insert into bets is refused', !!direct.error, direct.error?.message ?? 'insert went through')

const bSees = await B.from('bets').select('*').eq('market_id', market.id)
check('while open, B sees only own bet', bSees.data?.length === 1 && bSees.data[0].side === false,
  `${bSees.data?.length} rows`)
const pools = await B.rpc('market_pools', { p_team: team.id })
const p = pools.data?.find(r => r.market_id === market.id)
check('pool totals are public to the team', p?.yes_pool === 100 && p?.no_pool === 300 && p?.bettors === 2,
  JSON.stringify(p))
const cSees = await C.from('bets').select('*')
check('outsider C sees no bets', cSees.data?.length === 0)

// Settlement
const bs = await B.rpc('settle_market', { p_market: market.id, p_outcome: false })
check('B cannot settle a question he did not ask', !!bs.error, bs.error?.message ?? 'settled')
const as = await A.rpc('settle_market', { p_market: market.id, p_outcome: true })
check('A settles: YES', !as.error, as.error?.message)
const bAfter = await B.from('bets').select('*').eq('market_id', market.id)
check('after settling, B sees both bets', bAfter.data?.length === 2, `${bAfter.data?.length} rows`)
const st = await B.rpc('team_standings', { p_team: team.id })
const bal = Object.fromEntries((st.data ?? []).map(r => [r.display_name, r.balance]))
check('payout: A 1000-100+400 = 1300, B 700', bal.Alice === 1300 && bal.Bob === 700, JSON.stringify(bal))
const again = await A.rpc('settle_market', { p_market: market.id, p_outcome: false })
check('a market cannot be settled twice', !!again.error, again.error?.message ?? 'settled again')

console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed')
process.exit(failures ? 1 : 0)
