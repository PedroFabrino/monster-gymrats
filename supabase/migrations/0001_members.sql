-- 0001_members.sql: Member profiles linked to Supabase Auth users

create table if not exists public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 1 and 30),
  handle text not null unique check (handle ~ '^[a-z0-9_]{2,32}$'),
  avatar_color text not null default '#95D600' check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https?://'),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  signature_flavor_id text not null default 'ultra-zero',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_members_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_members_updated_at on public.members;
create trigger trg_members_updated_at
before update on public.members
for each row
execute function public.set_members_updated_at();

alter table public.members enable row level security;

drop policy if exists "members_select_authenticated" on public.members;
create policy "members_select_authenticated"
  on public.members
  for select
  to authenticated
  using (auth.uid() is not null);

drop policy if exists "members_insert_own" on public.members;
create policy "members_insert_own"
  on public.members
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "members_update_own" on public.members;
create policy "members_update_own"
  on public.members
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);
