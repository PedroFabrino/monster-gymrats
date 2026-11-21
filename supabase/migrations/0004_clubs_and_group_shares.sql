-- 0004_clubs_and_group_shares.sql: Permanent Clubs, Memberships, Invite RPCs, and Group Share Fan-Out

create table if not exists public.clubs (
  id text primary key check (id ~ '^[a-z0-9-]{2,64}$'),
  name text not null check (char_length(trim(name)) between 3 and 40),
  tagline text not null default 'Fresh Club. First can sets the tone.' check (char_length(tagline) <= 120),
  invite_code text not null unique check (invite_code ~ '^[A-Z0-9-]{2,32}$'),
  photo_mandatory boolean not null default true,
  created_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.club_members (
  club_id text not null references public.clubs(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (club_id, member_id)
);

create table if not exists public.group_shares (
  check_in_id uuid not null references public.check_ins(id) on delete cascade,
  target_type text not null check (target_type in ('club', 'challenge')),
  target_id text not null check (char_length(trim(target_id)) between 1 and 64),
  shared_by uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (check_in_id, target_type, target_id)
);

create index if not exists idx_clubs_invite_code_lower on public.clubs (lower(invite_code));
create index if not exists idx_club_members_member on public.club_members (member_id, joined_at desc);
create index if not exists idx_group_shares_target on public.group_shares (target_type, target_id, created_at desc);

create or replace function public.set_clubs_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_clubs_updated_at on public.clubs;
create trigger trg_clubs_updated_at
before update on public.clubs
for each row
execute function public.set_clubs_updated_at();

create or replace function public.is_club_member(p_club_id text, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.club_members as cm
    where cm.club_id = p_club_id and cm.member_id = p_user_id
  );
$$;

create or replace function public.is_club_admin(p_club_id text, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.club_members as cm
    where cm.club_id = p_club_id and cm.member_id = p_user_id and cm.role = 'admin'
  );
$$;

revoke all on function public.is_club_member(text, uuid) from public;
grant execute on function public.is_club_member(text, uuid) to authenticated;

revoke all on function public.is_club_admin(text, uuid) from public;
grant execute on function public.is_club_admin(text, uuid) to authenticated;

alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.group_shares enable row level security;

drop policy if exists "clubs_select_member" on public.clubs;
create policy "clubs_select_member"
  on public.clubs for select to authenticated
  using (public.is_club_member(id, auth.uid()) or created_by = auth.uid());

drop policy if exists "clubs_insert_creator" on public.clubs;
create policy "clubs_insert_creator"
  on public.clubs for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "clubs_update_admin" on public.clubs;
create policy "clubs_update_admin"
  on public.clubs for update to authenticated
  using (public.is_club_admin(id, auth.uid()))
  with check (public.is_club_admin(id, auth.uid()));

drop policy if exists "club_members_select_member" on public.club_members;
create policy "club_members_select_member"
  on public.club_members for select to authenticated
  using (public.is_club_member(club_id, auth.uid()) or member_id = auth.uid());

drop policy if exists "club_members_insert_self" on public.club_members;
create policy "club_members_insert_self"
  on public.club_members for insert to authenticated
  with check (
    member_id = auth.uid()
    and role = 'admin'
    and exists (
      select 1 from public.clubs as c
      where c.id = club_id and c.created_by = auth.uid()
    )
  );

drop policy if exists "group_shares_select_member" on public.group_shares;
create policy "group_shares_select_member"
  on public.group_shares for select to authenticated
  using (
    shared_by = auth.uid()
    or (target_type = 'club' and public.is_club_member(target_id, auth.uid()))
  );

drop policy if exists "group_shares_insert_own_member" on public.group_shares;
create policy "group_shares_insert_own_member"
  on public.group_shares for insert to authenticated
  with check (
    shared_by = auth.uid()
    and (target_type <> 'club' or public.is_club_member(target_id, auth.uid()))
    and exists (
      select 1
      from public.check_ins as ci
      where ci.id = check_in_id
        and ci.member_id = auth.uid()
    )
  );

drop policy if exists "check_ins_select_shared_club" on public.check_ins;
create policy "check_ins_select_shared_club"
  on public.check_ins for select to authenticated
  using (
    exists (
      select 1
      from public.group_shares as gs
      inner join public.club_members as cm
        on gs.target_type = 'club' and cm.club_id = gs.target_id
      where gs.check_in_id = check_ins.id
        and cm.member_id = auth.uid()
    )
  );

create or replace function public.get_club_invite_preview(p_code text)
returns table (
  id text,
  name text,
  tagline text,
  invite_code text,
  photo_mandatory boolean,
  member_count bigint,
  unlocked_flavors_count bigint,
  owner_id uuid,
  owner_display_name text,
  owner_handle text,
  owner_avatar_color text,
  owner_avatar_url text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_needle text := lower(trim(coalesce(p_code, '')));
begin
  if v_needle = '' then
    return;
  end if;

  return query
    select
      c.id,
      c.name,
      c.tagline,
      c.invite_code,
      c.photo_mandatory,
      (select count(*)::bigint from public.club_members as cm where cm.club_id = c.id) as member_count,
      (
        select count(distinct ci.flavor_id)::bigint
        from public.group_shares as gs
        inner join public.check_ins as ci on ci.id = gs.check_in_id
        inner join public.flavors as f on f.id = ci.flavor_id
        where gs.target_type = 'club'
          and gs.target_id = c.id
          and ci.status = 'verified'
          and ci.off_brand = false
          and f.catalog_status = 'canonical'
      ) as unlocked_flavors_count,
      m.id as owner_id,
      m.display_name as owner_display_name,
      m.handle as owner_handle,
      m.avatar_color as owner_avatar_color,
      m.avatar_url as owner_avatar_url
    from public.clubs as c
    left join public.members as m on m.id = c.created_by
    where lower(c.invite_code) = v_needle
    limit 1;
end;
$$;

revoke all on function public.get_club_invite_preview(text) from public;
grant execute on function public.get_club_invite_preview(text) to anon, authenticated;

create or replace function public.join_club_by_invite(p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_needle text := lower(trim(coalesce(p_code, '')));
  v_club_id text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select c.id into v_club_id
  from public.clubs as c
  where lower(c.invite_code) = v_needle
  limit 1;

  if v_club_id is null then
    raise exception 'Club invite was not found' using errcode = 'P0002';
  end if;

  insert into public.club_members (club_id, member_id, role)
  values (v_club_id, v_uid, 'member')
  on conflict (club_id, member_id) do nothing;

  return v_club_id;
end;
$$;

revoke all on function public.join_club_by_invite(text) from public;
grant execute on function public.join_club_by_invite(text) to authenticated;
