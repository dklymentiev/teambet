-- "How we find out": the rule that decides a market, written by its author when the
-- question is asked. Shown on the bet page so nobody argues about the verdict later.
alter table public.markets
  add column rules text check (rules is null or length(rules) <= 300);

-- The insert grant is per column (see init_schema), so the new column needs its own.
grant insert (rules) on public.markets to authenticated;
