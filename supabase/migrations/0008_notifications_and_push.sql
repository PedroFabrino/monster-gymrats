-- 0008_notifications_and_push.sql: Notification preferences, Web Push subscriptions, and Member notifications inbox

create table if not exists public.notification_preferences (
  member_id uuid primary key references public.members(id) on delete cascade,
  check_in boolean not null default true,
  dispute boolean not null default true,
  reaction boolean not null default true,
  mention boolean not null default true,
  recap boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  endpoint text not null check (endpoint ~ '^https://'),
  p256dh text not null check (char_length(p256dh) between 20 and 256),
  auth_secret text not null check (char_length(auth_secret) between 12 and 128),
  user_agent text check (user_agent is null or char_length(user_agent) <= 256),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, endpoint)
);

create table if not exists public.member_notifications (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  kind text not null check (kind in ('check_in', 'dispute', 'reaction', 'mention', 'recap')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  body text not null check (char_length(trim(body)) between 1 and 280),
  url text not null default '/clubs' check (url like '/%' and url not like '//%'),
  dedupe_key text,
  read boolean not null default false,
  posted_at timestamptz not null default now(),
  unique (member_id, dedupe_key)
);

create index if not exists idx_push_subscriptions_member
  on public.push_subscriptions (member_id);

create index if not exists idx_member_notifications_member_posted
  on public.member_notifications (member_id, posted_at desc);

alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.member_notifications enable row level security;

drop policy if exists "notification_preferences_select_own" on public.notification_preferences;
create policy "notification_preferences_select_own"
  on public.notification_preferences for select to authenticated
  using (member_id = auth.uid());

drop policy if exists "notification_preferences_insert_own" on public.notification_preferences;
create policy "notification_preferences_insert_own"
  on public.notification_preferences for insert to authenticated
  with check (member_id = auth.uid());

drop policy if exists "notification_preferences_update_own" on public.notification_preferences;
create policy "notification_preferences_update_own"
  on public.notification_preferences for update to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid());

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
  on public.push_subscriptions for select to authenticated
  using (member_id = auth.uid());

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions for insert to authenticated
  with check (member_id = auth.uid());

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own"
  on public.push_subscriptions for update to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid());

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions for delete to authenticated
  using (member_id = auth.uid());

drop policy if exists "member_notifications_select_own" on public.member_notifications;
create policy "member_notifications_select_own"
  on public.member_notifications for select to authenticated
  using (member_id = auth.uid());

drop policy if exists "member_notifications_update_own" on public.member_notifications;
create policy "member_notifications_update_own"
  on public.member_notifications for update to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid());

revoke update on public.member_notifications from authenticated;
grant update (read) on public.member_notifications to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'member_notifications'
    ) then
      alter publication supabase_realtime add table public.member_notifications;
    end if;
  end if;
end
$$;
