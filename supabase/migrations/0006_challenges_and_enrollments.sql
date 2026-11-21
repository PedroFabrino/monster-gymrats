-- 0006_challenges_and_enrollments.sql: Club & Community Challenges, Enrollments, and Group Share RLS

create table if not exists public.platform_admins (
  member_id uuid primary key references public.members(id) on delete cascade,
  granted_at timestamptz not null default now()
);

create table if not exists public.challenges (
  id text primary key check (id ~ '^[a-z0-9-]{2,64}$'),
  name text not null check (char_length(trim(name)) between 3 and 40),
  scope text not null check (scope in ('club', 'community')),
  club_id text references public.clubs(id) on delete cascade,
  brand_rule text not null default 'monster_only' check (
    brand_rule in ('monster_only', 'multi_brand')
  ),
  scoring text not null default 'total_cans' check (
    scoring in ('total_cans', 'flavor_dex', 'active_days', 'flavor_hunter')
  ),
  daily_point_cap integer not null default 1 check (daily_point_cap between 1 and 10),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (
    (scope = 'club' and club_id is not null)
    or (scope = 'community' and club_id is null)
  )
);

create table if not exists public.challenge_participants (
  challenge_id text not null references public.challenges(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, member_id)
);

create table if not exists public.challenge_clubs (
  challenge_id text not null references public.challenges(id) on delete cascade,
  club_id text not null references public.clubs(id) on delete cascade,
  enrolled_by uuid not null references public.members(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key (challenge_id, club_id)
);

create index if not exists idx_challenges_scope_ends
  on public.challenges (scope, ends_at desc);

create index if not exists idx_challenges_club
  on public.challenges (club_id, ends_at desc);

create index if not exists idx_challenge_participants_member
  on public.challenge_participants (member_id, joined_at desc);

create index if not exists idx_challenge_clubs_club
  on public.challenge_clubs (club_id, enrolled_at desc);

create or replace function public.is_platform_admin(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_user_id is not null
    and auth.uid() = p_user_id
    and exists (
      select 1
      from public.platform_admins as pa
      where pa.member_id = p_user_id
    );
$$;

create or replace function public.can_view_challenge(p_challenge_id text, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_user_id is not null
    and auth.uid() = p_user_id
    and exists (
      select 1
      from public.challenges as ch
      where ch.id = p_challenge_id
        and (
          ch.scope = 'community'
          or (
            ch.scope = 'club'
            and ch.club_id is not null
            and public.is_club_member(ch.club_id, p_user_id)
          )
        )
    );
$$;

create or replace function public.is_challenge_participant(p_challenge_id text, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_user_id is not null
    and auth.uid() = p_user_id
    and public.can_view_challenge(p_challenge_id, p_user_id)
    and (
      exists (
        select 1
        from public.challenge_participants as cp
        where cp.challenge_id = p_challenge_id
          and cp.member_id = p_user_id
      )
      or exists (
        select 1
        from public.challenge_clubs as cc
        inner join public.club_members as cm on cm.club_id = cc.club_id
        where cc.challenge_id = p_challenge_id
          and cm.member_id = p_user_id
      )
    );
$$;

revoke all on function public.is_platform_admin(uuid) from public;
grant execute on function public.is_platform_admin(uuid) to authenticated;

revoke all on function public.can_view_challenge(text, uuid) from public;
grant execute on function public.can_view_challenge(text, uuid) to authenticated;

revoke all on function public.is_challenge_participant(text, uuid) from public;
grant execute on function public.is_challenge_participant(text, uuid) to authenticated;

alter table public.platform_admins enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.challenge_clubs enable row level security;

drop policy if exists "platform_admins_select_own" on public.platform_admins;
create policy "platform_admins_select_own"
  on public.platform_admins for select to authenticated
  using (member_id = auth.uid());

drop policy if exists "challenges_select_visible" on public.challenges;
create policy "challenges_select_visible"
  on public.challenges for select to authenticated
  using (public.can_view_challenge(id, auth.uid()));

drop policy if exists "challenges_insert_admin" on public.challenges;
create policy "challenges_insert_admin"
  on public.challenges for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      (scope = 'club' and club_id is not null and public.is_club_admin(club_id, auth.uid()))
      or (scope = 'community' and club_id is null and public.is_platform_admin(auth.uid()))
    )
  );

drop policy if exists "challenge_participants_select_visible" on public.challenge_participants;
create policy "challenge_participants_select_visible"
  on public.challenge_participants for select to authenticated
  using (public.can_view_challenge(challenge_id, auth.uid()));

drop policy if exists "challenge_participants_insert_own" on public.challenge_participants;
create policy "challenge_participants_insert_own"
  on public.challenge_participants for insert to authenticated
  with check (
    member_id = auth.uid()
    and public.can_view_challenge(challenge_id, auth.uid())
  );

drop policy if exists "challenge_participants_delete_own" on public.challenge_participants;
create policy "challenge_participants_delete_own"
  on public.challenge_participants for delete to authenticated
  using (
    member_id = auth.uid()
    and public.can_view_challenge(challenge_id, auth.uid())
  );

drop policy if exists "challenge_clubs_select_visible" on public.challenge_clubs;
create policy "challenge_clubs_select_visible"
  on public.challenge_clubs for select to authenticated
  using (public.can_view_challenge(challenge_id, auth.uid()));

drop policy if exists "challenge_clubs_insert_club_admin" on public.challenge_clubs;
create policy "challenge_clubs_insert_club_admin"
  on public.challenge_clubs for insert to authenticated
  with check (
    enrolled_by = auth.uid()
    and public.is_club_admin(club_id, auth.uid())
    and exists (
      select 1
      from public.challenges as ch
      where ch.id = challenge_id
        and ch.scope = 'community'
    )
  );

drop policy if exists "challenge_clubs_delete_club_admin" on public.challenge_clubs;
create policy "challenge_clubs_delete_club_admin"
  on public.challenge_clubs for delete to authenticated
  using (public.is_club_admin(club_id, auth.uid()));

drop policy if exists "group_shares_select_member" on public.group_shares;
create policy "group_shares_select_member"
  on public.group_shares for select to authenticated
  using (
    shared_by = auth.uid()
    or (target_type = 'club' and public.is_club_member(target_id, auth.uid()))
    or (target_type = 'challenge' and public.can_view_challenge(target_id, auth.uid()))
  );

drop policy if exists "group_shares_insert_own_member" on public.group_shares;
create policy "group_shares_insert_own_member"
  on public.group_shares for insert to authenticated
  with check (
    shared_by = auth.uid()
    and (
      (target_type = 'club' and public.is_club_member(target_id, auth.uid()))
      or (target_type = 'challenge' and public.is_challenge_participant(target_id, auth.uid()))
    )
    and exists (
      select 1
      from public.check_ins as ci
      where ci.id = check_in_id
        and ci.member_id = auth.uid()
    )
  );

drop policy if exists "check_ins_select_shared_challenge" on public.check_ins;

create or replace function public.create_challenge_with_creator(
  p_id text,
  p_name text,
  p_scope text,
  p_club_id text,
  p_brand_rule text,
  p_scoring text,
  p_daily_point_cap integer,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns public.challenges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.challenges;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_scope = 'club' then
    if p_club_id is null or not public.is_club_admin(p_club_id, v_uid) then
      raise exception 'Only Club admins can create private Club Challenges' using errcode = '42501';
    end if;
  elsif p_scope = 'community' then
    if p_club_id is not null or not public.is_platform_admin(v_uid) then
      raise exception 'Only platform admins can create Community Challenges' using errcode = '42501';
    end if;
  else
    raise exception 'Invalid Challenge scope' using errcode = '22023';
  end if;

  insert into public.challenges (
    id, name, scope, club_id, brand_rule, scoring, daily_point_cap, starts_at, ends_at, created_by
  ) values (
    p_id, trim(p_name), p_scope, p_club_id, p_brand_rule, p_scoring, p_daily_point_cap,
    p_starts_at, p_ends_at, v_uid
  )
  returning * into v_row;

  insert into public.challenge_participants (challenge_id, member_id)
  values (v_row.id, v_uid)
  on conflict (challenge_id, member_id) do nothing;

  return v_row;
end;
$$;

create or replace function public.list_challenge_check_ins(p_challenge_id text)
returns table (
  id uuid,
  member_id uuid,
  brand_slug text,
  flavor_id text,
  consumed_at timestamptz,
  status text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.can_view_challenge(p_challenge_id, auth.uid()) then
    raise exception 'Challenge access denied' using errcode = '42501';
  end if;

  return query
    select
      ci.id,
      ci.member_id,
      ci.brand_slug,
      ci.flavor_id,
      ci.consumed_at,
      ci.status
    from public.group_shares as gs
    inner join public.check_ins as ci on ci.id = gs.check_in_id
    where gs.target_type = 'challenge'
      and gs.target_id = p_challenge_id
      and ci.status <> 'voided';
end;
$$;

revoke all on function public.create_challenge_with_creator(text, text, text, text, text, text, integer, timestamptz, timestamptz) from public;
grant execute on function public.create_challenge_with_creator(text, text, text, text, text, text, integer, timestamptz, timestamptz) to authenticated;

revoke all on function public.list_challenge_check_ins(text) from public;
grant execute on function public.list_challenge_check_ins(text) to authenticated;
