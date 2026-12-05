-- Teambet: a play-money prediction market for one team.
--
-- Rules the schema enforces, not the app:
-- * Every member starts with 1000 coins per team. The balance is never stored: it is
--   1000 - every stake + every payout, so it cannot drift from the bets.
-- * Payout is parimutuel: winners split the whole pot in proportion to their stake
--   (floor(stake * pot / winning_pool)). If nobody backed the outcome, everyone is refunded.
-- * Who bet which side stays hidden until the market closes; pool totals are public to
--   the team (that is the "knot" on the bet page).
-- * A bet goes in only through place_bet(), which checks the balance and the deadline in
--   one transaction. Direct INSERT on bets is not granted.
--
-- Amplify enables RLS on every new table by itself (amplify.auto_enable_rls) and grants
-- anon/authenticated nothing, so every policy and GRANT below is deliberate.

create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(name) between 1 and 60),
  invite_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 8),
  created_by  text not null default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.members (
  team_id      uuid not null references public.teams(id) on delete cascade,
  user_id      text not null,
  display_name text not null check (length(display_name) between 1 and 40),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (team_id, user_id)
);

create table public.markets (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  question   text not null check (length(question) between 5 and 200),
  created_by text not null default auth.uid(),
  closes_at  timestamptz not null,
  status     text not null default 'open' check (status in ('open', 'settled', 'cancelled')),
  outcome    boolean,                      -- true = YES won; null until settled
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'settled') = (outcome is not null))
);
create index markets_team_idx on public.markets (team_id, closes_at);

create table public.bets (
  id         uuid primary key default gen_random_uuid(),
  market_id  uuid not null references public.markets(id) on delete cascade,
  user_id    text not null,
  side       boolean not null,             -- true = YES
  amount     integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bets_market_idx on public.bets (market_id);
create index bets_user_idx on public.bets (user_id);

-- updated_at is set by the database, never by the client.
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger teams_updated   before update on public.teams   for each row execute function public.set_updated_at();
create trigger members_updated before update on public.members for each row execute function public.set_updated_at();
create trigger markets_updated before update on public.markets for each row execute function public.set_updated_at();
create trigger bets_updated    before update on public.bets    for each row execute function public.set_updated_at();

-- Membership test used by the policies. SECURITY DEFINER so a policy on members can ask
-- about members without recursing into its own policy.
create function public.is_member(p_team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m
                 where m.team_id = p_team and m.user_id = auth.uid());
$$;

-- Payout of one bet, 0 while the market is not settled.
create function public.bet_payout(p_bet public.bets) returns integer
language sql stable security definer set search_path = '' as $$
  select case
    when mk.status = 'cancelled' then p_bet.amount
    when mk.status <> 'settled' then 0
    when pool.win = 0 then p_bet.amount                         -- nobody backed it: refund
    when p_bet.side = mk.outcome then floor(p_bet.amount::numeric * pool.total / pool.win)::int
    else 0
  end
  from public.markets mk,
       lateral (select coalesce(sum(b.amount), 0) as total,
                       coalesce(sum(b.amount) filter (where b.side = mk.outcome), 0) as win
                from public.bets b where b.market_id = mk.id) pool
  where mk.id = p_bet.market_id;
$$;

-- Balance of one member in one team.
create function public.balance_of(p_team uuid, p_user text) returns integer
language sql stable security definer set search_path = '' as $$
  select 1000
       - coalesce(sum(b.amount), 0)::int
       + coalesce(sum(public.bet_payout(b)), 0)::int
  from public.bets b
  join public.markets mk on mk.id = b.market_id
  where mk.team_id = p_team and b.user_id = p_user;
$$;

-- Policies. A team, its members and its markets are visible to its members only.
create policy teams_read   on public.teams   for select to authenticated using (public.is_member(id));
create policy members_read on public.members for select to authenticated using (public.is_member(team_id));
create policy markets_read on public.markets for select to authenticated using (public.is_member(team_id));
create policy markets_add  on public.markets for insert to authenticated
  with check (public.is_member(team_id) and created_by = auth.uid() and status = 'open' and closes_at > now());
-- Bets: your own always; everyone's once the market is no longer taking bets.
create policy bets_read on public.bets for select to authenticated using (
  user_id = auth.uid()
  or exists (select 1 from public.markets mk
             where mk.id = market_id and public.is_member(mk.team_id)
               and (mk.status <> 'open' or mk.closes_at <= now()))
);

grant select on public.teams, public.members, public.markets, public.bets to authenticated;
grant insert (team_id, question, closes_at) on public.markets to authenticated;

-- Start a team; the creator becomes its first member.
create function public.create_team(p_name text, p_display_name text) returns public.teams
language plpgsql security definer set search_path = '' as $$
declare t public.teams;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  insert into public.teams (name, created_by) values (p_name, auth.uid()) returning * into t;
  insert into public.members (team_id, user_id, display_name) values (t.id, auth.uid(), p_display_name);
  return t;
end $$;

-- Join by invite code. Joining twice is harmless and returns the same team.
create function public.join_team(p_invite_code text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_team uuid;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select id into v_team from public.teams where invite_code = p_invite_code;
  if v_team is null then raise exception 'no team with this invite code'; end if;
  insert into public.members (team_id, user_id, display_name)
  values (v_team, auth.uid(), p_display_name)
  on conflict (team_id, user_id) do nothing;
  return v_team;
end $$;

-- Place a bet. The member row is locked so two bets from the same person cannot both pass
-- the balance check. Returns the balance left.
create function public.place_bet(p_market uuid, p_side boolean, p_amount integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare mk public.markets; v_balance integer;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'stake must be positive'; end if;
  select * into mk from public.markets where id = p_market;
  if mk.id is null or not public.is_member(mk.team_id) then raise exception 'no such market'; end if;
  if mk.status <> 'open' or mk.closes_at <= now() then raise exception 'betting is closed'; end if;
  perform 1 from public.members where team_id = mk.team_id and user_id = auth.uid() for update;
  v_balance := public.balance_of(mk.team_id, auth.uid());
  if v_balance < p_amount then raise exception 'not enough coins: % left', v_balance; end if;
  insert into public.bets (market_id, user_id, side, amount) values (p_market, auth.uid(), p_side, p_amount);
  return v_balance - p_amount;
end $$;

-- Settle a market. Only the person who asked the question can settle it.
create function public.settle_market(p_market uuid, p_outcome boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare mk public.markets;
begin
  select * into mk from public.markets where id = p_market for update;
  if mk.id is null or not public.is_member(mk.team_id) then raise exception 'no such market'; end if;
  if mk.created_by <> auth.uid() then raise exception 'only the author can settle this market'; end if;
  if mk.status <> 'open' then raise exception 'market is already %', mk.status; end if;
  update public.markets set status = 'settled', outcome = p_outcome, settled_at = now()
  where id = p_market;
end $$;

-- Pool totals per market of a team: public to the team even while bets are hidden.
create function public.market_pools(p_team uuid)
returns table (market_id uuid, yes_pool integer, no_pool integer, bettors integer)
language sql stable security definer set search_path = '' as $$
  select mk.id,
         coalesce(sum(b.amount) filter (where b.side), 0)::int,
         coalesce(sum(b.amount) filter (where not b.side), 0)::int,
         count(distinct b.user_id)::int
  from public.markets mk
  left join public.bets b on b.market_id = mk.id
  where mk.team_id = p_team and public.is_member(p_team)
  group by mk.id;
$$;

-- Leaderboard of a team.
create function public.team_standings(p_team uuid)
returns table (user_id text, display_name text, balance integer, bets integer, wins integer)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.display_name,
         public.balance_of(p_team, m.user_id),
         count(b.id)::int,
         count(b.id) filter (where mk.status = 'settled' and b.side = mk.outcome)::int
  from public.members m
  left join public.bets b on b.user_id = m.user_id
       and b.market_id in (select id from public.markets where team_id = p_team)
  left join public.markets mk on mk.id = b.market_id
  where m.team_id = p_team and public.is_member(p_team)
  group by m.user_id, m.display_name
  order by 3 desc;
$$;

-- Functions are executable by PUBLIC by default in Postgres; open only what the app calls.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.create_team(text, text), public.join_team(text, text),
  public.place_bet(uuid, boolean, integer), public.settle_market(uuid, boolean),
  public.market_pools(uuid), public.team_standings(uuid), public.is_member(uuid)
  to authenticated;
