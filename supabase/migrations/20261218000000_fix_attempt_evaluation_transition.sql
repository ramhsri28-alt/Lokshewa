-- Fix the attempt evaluation transition.
--
-- Migration 3's enforce_attempt_immutability() trigger made every submitted
-- attempt fully read-only, which contradicts its own status-transition rule
-- allowing submitted -> evaluated. The application grades an in_progress
-- attempt by first moving it to submitted, then closing it as evaluated with
-- the score; the trigger rejected that second update with 23514
-- ("A submitted attempt is read-only."), leaving every digital and printed
-- attempt stuck in `submitted` with no score.
--
-- This forward-only migration redefines the trigger function so the single
-- permitted submitted -> evaluated close is allowed, while everything else
-- stays frozen: owner, paper, configuration (and its snapshot), started_at and
-- time_limit_seconds never change, submitted_at never changes after submission,
-- answers cannot change once submitted (enforced by the attempt-question
-- trigger), evaluated attempts stay read-only, and no other status transition
-- is possible. No tables, columns, grants or policies change; RLS is untouched.

create or replace function public.enforce_attempt_immutability()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Owner, paper and configuration are fixed for the life of the attempt.
  if new.user_id is distinct from old.user_id
     or new.paper_id is distinct from old.paper_id
     or new.configuration_id is distinct from old.configuration_id
     or new.configuration_snapshot is distinct from old.configuration_snapshot
     or new.started_at is distinct from old.started_at
     or new.time_limit_seconds is distinct from old.time_limit_seconds then
    raise exception 'An attempt cannot change its owner, paper or configuration.'
      using errcode = 'check_violation';
  end if;

  if old.status = 'evaluated' then
    raise exception 'An evaluated attempt is read-only.' using errcode = 'check_violation';
  end if;

  -- A submitted attempt is frozen, except for the one permitted close:
  -- submitted -> evaluated, which records the grade. submitted_at itself is
  -- part of the frozen record and can never move.
  if old.status = 'submitted' then
    if new.submitted_at is distinct from old.submitted_at then
      raise exception 'A submitted attempt is read-only.' using errcode = 'check_violation';
    end if;
    if new.status is distinct from old.status and new.status <> 'evaluated' then
      raise exception 'A submitted attempt is read-only.' using errcode = 'check_violation';
    end if;
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status in ('in_progress', 'abandoned'))
      or (old.status = 'in_progress' and new.status in ('submitted', 'abandoned'))
      or (old.status = 'submitted' and new.status = 'evaluated')
    ) then
      raise exception 'Attempt status cannot change from % to %.', old.status, new.status
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_attempt_immutability() from public;
