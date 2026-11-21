-- 0005_club_timeline_chat_reactions_comments.sql: Unified Club Timeline Chat, Reactions, Comments & Photo/Realtime Security

create table if not exists public.club_messages (
  id uuid primary key default gen_random_uuid(),
  club_id text not null references public.clubs(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  posted_at timestamptz not null default now()
);

create table if not exists public.check_in_reactions (
  check_in_id uuid not null references public.check_ins(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  kind text not null check (kind in ('bolt', 'heart', 'siren')),
  created_at timestamptz not null default now(),
  primary key (check_in_id, member_id, kind)
);

create table if not exists public.check_in_comments (
  id uuid primary key default gen_random_uuid(),
  check_in_id uuid not null references public.check_ins(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 280),
  posted_at timestamptz not null default now()
);

create index if not exists idx_club_messages_club_posted
  on public.club_messages (club_id, posted_at asc, id asc);

create index if not exists idx_check_in_comments_check_in_posted
  on public.check_in_comments (check_in_id, posted_at asc, id asc);

create or replace function public.can_access_shared_check_in(
  p_check_in_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    p_user_id is not null
    and auth.uid() = p_user_id
    and (
      exists (
        select 1
        from public.check_ins as ci
        where ci.id = p_check_in_id
          and ci.member_id = p_user_id
      )
      or exists (
        select 1
        from public.group_shares as gs
        inner join public.club_members as cm
          on gs.target_type = 'club' and cm.club_id = gs.target_id
        where gs.check_in_id = p_check_in_id
          and cm.member_id = p_user_id
      )
    );
$$;

revoke all on function public.can_access_shared_check_in(uuid, uuid) from public;
grant execute on function public.can_access_shared_check_in(uuid, uuid) to authenticated;

alter table public.club_messages enable row level security;
alter table public.check_in_reactions enable row level security;
alter table public.check_in_comments enable row level security;

drop policy if exists "club_messages_select_member" on public.club_messages;
create policy "club_messages_select_member"
  on public.club_messages for select to authenticated
  using (public.is_club_member(club_id, auth.uid()));

drop policy if exists "club_messages_insert_member" on public.club_messages;
create policy "club_messages_insert_member"
  on public.club_messages for insert to authenticated
  with check (
    member_id = auth.uid()
    and public.is_club_member(club_id, auth.uid())
  );

drop policy if exists "check_in_reactions_select_shared" on public.check_in_reactions;
create policy "check_in_reactions_select_shared"
  on public.check_in_reactions for select to authenticated
  using (public.can_access_shared_check_in(check_in_id, auth.uid()));

drop policy if exists "check_in_reactions_insert_shared" on public.check_in_reactions;
create policy "check_in_reactions_insert_shared"
  on public.check_in_reactions for insert to authenticated
  with check (
    member_id = auth.uid()
    and public.can_access_shared_check_in(check_in_id, auth.uid())
  );

drop policy if exists "check_in_reactions_delete_own" on public.check_in_reactions;
create policy "check_in_reactions_delete_own"
  on public.check_in_reactions for delete to authenticated
  using (
    member_id = auth.uid()
    and public.can_access_shared_check_in(check_in_id, auth.uid())
  );

drop policy if exists "check_in_comments_select_shared" on public.check_in_comments;
create policy "check_in_comments_select_shared"
  on public.check_in_comments for select to authenticated
  using (public.can_access_shared_check_in(check_in_id, auth.uid()));

drop policy if exists "check_in_comments_insert_shared" on public.check_in_comments;
create policy "check_in_comments_insert_shared"
  on public.check_in_comments for insert to authenticated
  with check (
    member_id = auth.uid()
    and public.can_access_shared_check_in(check_in_id, auth.uid())
  );

drop policy if exists "check_in_photos_select_authenticated" on storage.objects;
drop policy if exists "check_in_photos_select_shared_club" on storage.objects;
create policy "check_in_photos_select_shared_club"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'check-in-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.check_ins as ci
        where ci.photo_path = name
          and public.can_access_shared_check_in(ci.id, auth.uid())
      )
    )
  );

create or replace function public.toggle_check_in_reaction(
  p_check_in_id uuid,
  p_kind text
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not public.can_access_shared_check_in(p_check_in_id, v_uid) then
    raise exception 'Check-In access denied' using errcode = '42501';
  end if;

  delete from public.check_in_reactions
  where check_in_id = p_check_in_id
    and member_id = v_uid
    and kind = p_kind;
  get diagnostics v_deleted = row_count;

  if v_deleted > 0 then
    return false;
  end if;

  insert into public.check_in_reactions (check_in_id, member_id, kind)
  values (p_check_in_id, v_uid, p_kind)
  on conflict (check_in_id, member_id, kind) do nothing;

  return true;
end;
$$;

revoke all on function public.toggle_check_in_reaction(uuid, text) from public;
grant execute on function public.toggle_check_in_reaction(uuid, text) to authenticated;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['group_shares', 'club_messages', 'check_in_reactions', 'check_in_comments'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end
$$;
