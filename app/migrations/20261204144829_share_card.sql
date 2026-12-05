-- What a shared link shows before anyone signs in: the share card image and the page title.
-- A link preview is fetched by a chat app or social network with no session, so this is the
-- one thing anon may read. It gives the question, the team name and the two pool totals of a
-- single market, found by its id (a random uuid, known only to whoever got the link).
-- Never who bet, never how much each person put in, never the invite code.
create function public.market_card(p_market uuid)
returns table (team_name text, question text, status text, outcome boolean,
               closes_at timestamptz, yes_pool integer, no_pool integer)
language sql stable security definer set search_path = '' as $$
  select t.name, mk.question, mk.status, mk.outcome, mk.closes_at,
         coalesce(sum(b.amount) filter (where b.side), 0)::int,
         coalesce(sum(b.amount) filter (where not b.side), 0)::int
  from public.markets mk
  join public.teams t on t.id = mk.team_id
  left join public.bets b on b.market_id = mk.id
  where mk.id = p_market
  group by t.name, mk.question, mk.status, mk.outcome, mk.closes_at;
$$;

revoke execute on function public.market_card(uuid) from public;
grant execute on function public.market_card(uuid) to anon, authenticated;
