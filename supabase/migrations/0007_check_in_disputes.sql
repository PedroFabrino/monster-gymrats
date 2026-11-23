-- 0007_check_in_disputes.sql: Call BS Disputes, Quorum Voiding & Admin Resolution RPCs

create table if not exists public.check_in_disputes (
  id uuid primary key default gen_random_uuid(),
  check_in_id uuid not null references public.check_ins(id) on delete cascade,
  club_id text not null references public.clubs(id) on delete cascade,
  raised_by uuid not null references public.members(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 3 and 160),
  votes_needed integer not null check (votes_needed >= 2),
  expires_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'cleared', 'voided')),
  resolved_by uuid references public.members(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (check_in_id, club_id)
);

create table if not exists public.check_in_dispute_votes (
  dispute_id uuid not null references public.check_in_disputes(id) on delete cascade,
  check_in_id uuid not null references public.check_ins(id) on delete cascade,
  voter_id uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (dispute_id, voter_id)
);

create index if not exists idx_check_in_disputes_club_check_in on public.check_in_disputes (club_id, check_in_id);
create index if not exists idx_check_in_dispute_votes_dispute on public.check_in_dispute_votes (dispute_id, created_at asc);

alter table public.check_in_disputes enable row level security;
alter table public.check_in_dispute_votes enable row level security;

drop policy if exists "check_in_disputes_select_shared" on public.check_in_disputes;
create policy "check_in_disputes_select_shared"
  on public.check_in_disputes for select to authenticated
  using (public.is_club_member(club_id, auth.uid()) and public.can_access_shared_check_in(check_in_id, auth.uid()));

drop policy if exists "check_in_dispute_votes_select_shared" on public.check_in_dispute_votes;
create policy "check_in_dispute_votes_select_shared"
  on public.check_in_dispute_votes for select to authenticated
  using (exists (
    select 1 from public.check_in_disputes as d
    where d.id = dispute_id and public.is_club_member(d.club_id, auth.uid())
      and public.can_access_shared_check_in(d.check_in_id, auth.uid())
  ));

create or replace function public.open_check_in_dispute(
  p_dispute_id uuid, p_club_id text, p_check_in_id uuid, p_reason text
)
returns table (
  id uuid, check_in_id uuid, raised_by uuid, reason text, voter_ids uuid[],
  votes_needed integer, expires_at timestamptz, status text, check_in_status text
)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_reason text := trim(coalesce(p_reason, ''));
  v_author uuid; v_ci_status text; v_disp public.check_in_disputes%rowtype; v_needed integer;
begin
  if v_uid is null or not public.is_club_member(p_club_id, v_uid) then
    raise exception 'Only Club members can open a Dispute' using errcode = '42501';
  end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 160 then
    raise exception 'Dispute reason must be 3-160 characters' using errcode = '22023';
  end if;
  select ci.member_id, ci.status into v_author, v_ci_status from public.check_ins as ci
  inner join public.group_shares as gs on gs.check_in_id = ci.id and gs.target_type = 'club' and gs.target_id = p_club_id
  where ci.id = p_check_in_id for update of ci;
  if v_author is null then raise exception 'Check-In was not found in this Club' using errcode = 'P0002'; end if;
  if v_author = v_uid then raise exception 'You cannot dispute your own Check-In' using errcode = '22023'; end if;
  if v_ci_status = 'voided' then raise exception 'Voided Check-Ins cannot be disputed' using errcode = '22023'; end if;

  select d.* into v_disp from public.check_in_disputes as d
  where d.check_in_id = p_check_in_id and d.club_id = p_club_id for update of d;
  if v_disp.status = 'cleared' then raise exception 'Cleared Check-Ins cannot be re-disputed' using errcode = '22023'; end if;
  if v_disp.status = 'open' and v_disp.expires_at >= now() then
    raise exception 'A Dispute is already open on this Check-In' using errcode = '22023';
  end if;
  if v_disp.id is not null then delete from public.check_in_disputes as d where d.id = v_disp.id; end if;

  select greatest(2, ceil(0.30 * count(*))::integer) into v_needed from public.club_members where club_id = p_club_id;
  insert into public.check_in_disputes (id, check_in_id, club_id, raised_by, reason, votes_needed, expires_at, status)
  values (coalesce(p_dispute_id, gen_random_uuid()), p_check_in_id, p_club_id, v_uid, v_reason, v_needed, now() + interval '48 hours', 'open')
  returning public.check_in_disputes.id into p_dispute_id;
  insert into public.check_in_dispute_votes (dispute_id, check_in_id, voter_id) values (p_dispute_id, p_check_in_id, v_uid) on conflict do nothing;

  return query
    select d.id, d.check_in_id, d.raised_by, d.reason,
      array(select v.voter_id from public.check_in_dispute_votes as v where v.dispute_id = d.id order by v.created_at asc),
      d.votes_needed, d.expires_at, d.status, v_ci_status
    from public.check_in_disputes as d where d.id = p_dispute_id;
end;
$$;

create or replace function public.vote_check_in_dispute(p_club_id text, p_check_in_id uuid)
returns table (
  id uuid, check_in_id uuid, raised_by uuid, reason text, voter_ids uuid[],
  votes_needed integer, expires_at timestamptz, status text, check_in_status text
)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_author uuid; v_ci_status text; v_disp public.check_in_disputes%rowtype; v_votes integer;
begin
  if v_uid is null or not public.is_club_member(p_club_id, v_uid) then
    raise exception 'Only Club members can vote on a Dispute' using errcode = '42501';
  end if;
  select ci.member_id, ci.status into v_author, v_ci_status from public.check_ins as ci
  inner join public.group_shares as gs on gs.check_in_id = ci.id and gs.target_type = 'club' and gs.target_id = p_club_id
  where ci.id = p_check_in_id for update of ci;
  if v_author is null then raise exception 'Check-In was not found in this Club' using errcode = 'P0002'; end if;
  if v_author = v_uid then raise exception 'You cannot vote on a Dispute against your own Check-In' using errcode = '22023'; end if;

  select d.* into v_disp from public.check_in_disputes as d
  where d.check_in_id = p_check_in_id and d.club_id = p_club_id for update of d;
  if v_disp.id is null then raise exception 'Dispute was not found' using errcode = 'P0002'; end if;
  if v_disp.status <> 'open' or v_ci_status = 'voided' then raise exception 'Dispute is no longer open' using errcode = '22023'; end if;
  if now() > v_disp.expires_at then raise exception 'Dispute voting window has expired' using errcode = '22023'; end if;
  if exists (select 1 from public.check_in_dispute_votes as v where v.dispute_id = v_disp.id and v.voter_id = v_uid) then
    raise exception 'You already voted on this Dispute' using errcode = '22023';
  end if;

  insert into public.check_in_dispute_votes (dispute_id, check_in_id, voter_id) values (v_disp.id, p_check_in_id, v_uid);
  select count(*)::integer into v_votes from public.check_in_dispute_votes as v where v.dispute_id = v_disp.id;
  if v_votes >= v_disp.votes_needed then
    update public.check_in_disputes as d set status = 'voided', resolved_by = v_uid, resolved_at = now() where d.id = v_disp.id;
    update public.check_ins as ci set status = 'voided' where ci.id = p_check_in_id;
    v_ci_status := 'voided';
  end if;

  return query
    select d.id, d.check_in_id, d.raised_by, d.reason,
      array(select v.voter_id from public.check_in_dispute_votes as v where v.dispute_id = d.id order by v.created_at asc),
      d.votes_needed, d.expires_at, d.status, v_ci_status
    from public.check_in_disputes as d where d.id = v_disp.id;
end;
$$;

create or replace function public.resolve_check_in_dispute(
  p_dispute_id uuid, p_club_id text, p_check_in_id uuid, p_outcome text, p_reason text default null
)
returns table (
  id uuid, check_in_id uuid, raised_by uuid, reason text, voter_ids uuid[],
  votes_needed integer, expires_at timestamptz, status text, check_in_status text
)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_ci_status text; v_disp public.check_in_disputes%rowtype; v_needed integer; v_target_id uuid;
  v_reason text := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Voided by Club admin');
begin
  if v_uid is null or not public.is_club_admin(p_club_id, v_uid) then
    raise exception 'Only Club admins can resolve a Dispute' using errcode = '42501';
  end if;
  if p_outcome not in ('cleared', 'voided') then raise exception 'Invalid Dispute outcome' using errcode = '22023'; end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 160 then
    raise exception 'Dispute reason must be 3-160 characters' using errcode = '22023';
  end if;

  select ci.status into v_ci_status from public.check_ins as ci
  inner join public.group_shares as gs on gs.check_in_id = ci.id and gs.target_type = 'club' and gs.target_id = p_club_id
  where ci.id = p_check_in_id for update of ci;
  if v_ci_status is null then raise exception 'Check-In was not found in this Club' using errcode = 'P0002'; end if;
  select d.* into v_disp from public.check_in_disputes as d
  where d.check_in_id = p_check_in_id and d.club_id = p_club_id for update of d;

  if p_outcome = 'cleared' then
    if v_disp.id is null or v_disp.status <> 'open' then raise exception 'Only an open Dispute can be cleared' using errcode = '22023'; end if;
    update public.check_in_disputes as d set status = 'cleared', resolved_by = v_uid, resolved_at = now() where d.id = v_disp.id;
    v_target_id := v_disp.id;
  else
    if v_ci_status = 'voided' then raise exception 'Check-In is already voided' using errcode = '22023'; end if;
    if v_disp.id is not null and v_disp.status = 'open' then
      update public.check_in_disputes as d set status = 'voided', resolved_by = v_uid, resolved_at = now() where d.id = v_disp.id;
      v_target_id := v_disp.id;
    else
      if v_disp.id is not null then delete from public.check_in_disputes as d where d.id = v_disp.id; end if;
      select greatest(2, ceil(0.30 * count(*))::integer) into v_needed from public.club_members where club_id = p_club_id;
      insert into public.check_in_disputes (id, check_in_id, club_id, raised_by, reason, votes_needed, expires_at, status, resolved_by, resolved_at)
      values (coalesce(p_dispute_id, gen_random_uuid()), p_check_in_id, p_club_id, v_uid, v_reason, v_needed, now() + interval '48 hours', 'voided', v_uid, now())
      returning public.check_in_disputes.id into v_target_id;
      insert into public.check_in_dispute_votes (dispute_id, check_in_id, voter_id) values (v_target_id, p_check_in_id, v_uid) on conflict do nothing;
    end if;
    update public.check_ins as ci set status = 'voided' where ci.id = p_check_in_id;
    v_ci_status := 'voided';
  end if;

  return query
    select d.id, d.check_in_id, d.raised_by, d.reason,
      array(select v.voter_id from public.check_in_dispute_votes as v where v.dispute_id = d.id order by v.created_at asc),
      d.votes_needed, d.expires_at, d.status, v_ci_status
    from public.check_in_disputes as d where d.id = v_target_id;
end;
$$;

revoke all on function public.open_check_in_dispute(uuid, text, uuid, text) from public;
grant execute on function public.open_check_in_dispute(uuid, text, uuid, text) to authenticated;
revoke all on function public.vote_check_in_dispute(text, uuid) from public;
grant execute on function public.vote_check_in_dispute(text, uuid) to authenticated;
revoke all on function public.resolve_check_in_dispute(uuid, text, uuid, text, text) from public;
grant execute on function public.resolve_check_in_dispute(uuid, text, uuid, text, text) to authenticated;

do $$
declare v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['check_in_disputes', 'check_in_dispute_votes', 'check_ins'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end
$$;
