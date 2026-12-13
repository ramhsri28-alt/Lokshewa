-- Stage 5.2 · Shared AI request limit
--
-- One fixed-window counter per user, shared by every server instance that
-- talks to the same database. The counter is changed by one SQL statement, so
-- two concurrent requests cannot both read "one left" and both pass.
--
-- Boundaries kept by this migration:
--   * The table is private. No client role receives a grant and there is no
--     policy, so a signed-in browser cannot read or change a counter.
--   * The only client entry point is `consume_ai_rate_limit`. It refuses a
--     user id that does not match the caller's token.
--   * The purge function is executable by `service_role` only. It is not
--     scheduled here; a scheduled job must call it.
--   * No AI key, question text or answer is stored. Only a user id, a window
--     start and a hit count.
--
-- Forward only: never edit this file after it is applied.

create table if not exists public.ai_rate_limits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Start of the fixed window, aligned to the window size.
  window_start timestamptz not null,
  hits integer not null default 0,
  created_at timestamptz not null default now(),
  constraint ai_rate_limits_pkey primary key (user_id, window_start),
  constraint ai_rate_limits_hits_range check (hits >= 0 and hits <= 1000000)
);

comment on table public.ai_rate_limits is
  'Fixed-window AI request counter. Private: the owner reaches it only through consume_ai_rate_limit().';

create index if not exists ai_rate_limits_window_idx
  on public.ai_rate_limits (window_start);

-- 1. Access rules -----------------------------------------------------------

alter table public.ai_rate_limits enable row level security;

-- Deliberately no policy. Row level security plus no policy means no client
-- role can read or write the table. The functions below are the only path.
revoke all on table public.ai_rate_limits from anon;
revoke all on table public.ai_rate_limits from authenticated;

-- 2. Atomic consume ---------------------------------------------------------
--
-- One statement does the check and the increment. `on conflict ... do update
-- ... where hits < p_limit` locks the existing row, so a second request waits
-- and then sees the new count. A read-then-write pair would let two requests
-- pass on the last slot.

create or replace function public.consume_ai_rate_limit(
  p_user_id uuid,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, remaining integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_now timestamptz := clock_timestamp();
  v_window_start timestamptz;
  v_hits integer;
begin
  if v_caller is null then
    raise exception 'a rate limit needs a signed-in user' using errcode = '28000';
  end if;
  if p_user_id is null or p_user_id <> v_caller then
    raise exception 'a user may not use another user rate limit' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'rate limit must be between 1 and 1000' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 3600 then
    raise exception 'rate limit window must be between 1 and 3600 seconds' using errcode = '22023';
  end if;

  v_window_start :=
    to_timestamp(floor(extract(epoch from clock_timestamp()) / p_window_seconds) * p_window_seconds);

  insert into public.ai_rate_limits as target (user_id, window_start, hits)
  values (v_caller, v_window_start, 1)
  on conflict (user_id, window_start) do update
    set hits = target.hits + 1
    where target.hits < p_limit
  returning target.hits into v_hits;

  -- No row came back: the conflict path ran and its WHERE stopped the update,
  -- so the window is full.
  if v_hits is null then
    return query
      select false, 0, v_window_start + make_interval(secs => p_window_seconds);
    return;
  end if;

  return query
    select true,
           greatest(p_limit - v_hits, 0),
           v_window_start + make_interval(secs => p_window_seconds);
end;
$$;

comment on function public.consume_ai_rate_limit(uuid, integer, integer) is
  'Atomically count one AI request for the caller. Returns the decision only.';

-- A new function is executable by PUBLIC by default. Take that away first.
revoke execute on function public.consume_ai_rate_limit(uuid, integer, integer) from public;
revoke execute on function public.consume_ai_rate_limit(uuid, integer, integer) from anon;
grant execute on function public.consume_ai_rate_limit(uuid, integer, integer) to authenticated;

-- 3. Cleanup ----------------------------------------------------------------

create or replace function public.purge_ai_rate_limits(p_older_than_seconds integer default 3600)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if p_older_than_seconds is null or p_older_than_seconds < 60 then
    raise exception 'a purge window must be at least 60 seconds' using errcode = '22023';
  end if;

  delete from public.ai_rate_limits t
   where t.window_start < clock_timestamp() - make_interval(secs => p_older_than_seconds);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

comment on function public.purge_ai_rate_limits(integer) is
  'Remove counters older than the given age. service_role only; not scheduled by this migration.';

revoke execute on function public.purge_ai_rate_limits(integer) from public;
revoke execute on function public.purge_ai_rate_limits(integer) from anon;
revoke execute on function public.purge_ai_rate_limits(integer) from authenticated;
grant execute on function public.purge_ai_rate_limits(integer) to service_role;
