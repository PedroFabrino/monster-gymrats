-- 0002_catalog_and_check_ins.sql: Canonical Brand & Flavor catalog, Flavor Requests, Check-Ins, and Photo Storage

create table if not exists public.brands (
  slug text primary key check (slug in ('monster', 'redbull', 'reign')),
  name text not null,
  is_primary_monster boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.flavors (
  id text primary key,
  brand_slug text not null references public.brands(slug),
  name text not null,
  series text not null check (
    series in ('Ultra', 'Original', 'Juice', 'Rehab', 'Java', 'Reserve', 'Nitro', 'Off-Brand')
  ),
  default_volume_ml integer not null check (default_volume_ml in (355, 473, 500, 710)),
  caffeine_mg integer not null check (caffeine_mg >= 0),
  sugar_g integer not null check (sugar_g >= 0),
  color_hex text not null check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  accent_hex text not null check (accent_hex ~ '^#[0-9A-Fa-f]{6}$'),
  visual_cues text not null default '',
  barcodes text[] not null default '{}',
  catalog_status text not null default 'canonical' check (
    catalog_status in ('canonical', 'provisional', 'merged', 'rejected')
  ),
  merged_into_flavor_id text references public.flavors(id),
  created_by uuid references public.members(id),
  created_at timestamptz not null default now()
);

create table if not exists public.flavor_requests (
  id uuid primary key default gen_random_uuid(),
  provisional_flavor_id text not null references public.flavors(id),
  submitted_by uuid not null references public.members(id),
  brand_slug text not null references public.brands(slug),
  requested_name text not null check (char_length(trim(requested_name)) between 1 and 60),
  series text not null check (
    series in ('Ultra', 'Original', 'Juice', 'Rehab', 'Java', 'Reserve', 'Nitro', 'Off-Brand')
  ),
  barcode text,
  status text not null default 'pending' check (status in ('pending', 'merged', 'rejected')),
  merged_into_flavor_id text references public.flavors(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id),
  brand_slug text not null references public.brands(slug),
  flavor_id text not null references public.flavors(id),
  requested_flavor_name text,
  volume_ml integer not null check (volume_ml in (355, 473, 500, 710)),
  rating smallint check (rating is null or rating between 1 and 5),
  price_cents integer check (price_cents is null or price_cents >= 0),
  caption text not null default '' check (char_length(caption) <= 140),
  photo_path text,
  photo_sha256 text not null unique check (photo_sha256 ~ '^[0-9a-f]{64}$'),
  photo_phash text not null check (photo_phash ~ '^[0-9a-f]{16}$'),
  exif_captured_at timestamptz,
  consumed_at timestamptz not null,
  posted_at timestamptz not null default now(),
  retroactive boolean not null default false,
  unverified boolean not null default false,
  off_brand boolean not null default false,
  status text not null default 'verified' check (status in ('verified', 'pending_flavor', 'voided'))
);

create index if not exists idx_flavors_barcodes on public.flavors using gin (barcodes);
create index if not exists idx_check_ins_phash on public.check_ins (photo_phash);
create index if not exists idx_check_ins_member_consumed
  on public.check_ins (member_id, consumed_at desc);

create or replace function public.set_flavor_requests_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_flavor_requests_updated_at on public.flavor_requests;
create trigger trg_flavor_requests_updated_at
before update on public.flavor_requests
for each row
execute function public.set_flavor_requests_updated_at();

alter table public.brands enable row level security;
alter table public.flavors enable row level security;
alter table public.flavor_requests enable row level security;
alter table public.check_ins enable row level security;

drop policy if exists "brands_select_authenticated" on public.brands;
drop policy if exists "brands_select_public" on public.brands;
create policy "brands_select_public"
  on public.brands for select to anon, authenticated using (true);

drop policy if exists "flavors_select_authenticated" on public.flavors;
drop policy if exists "flavors_select_public" on public.flavors;
create policy "flavors_select_public"
  on public.flavors for select to anon, authenticated using (true);

drop policy if exists "flavors_insert_provisional" on public.flavors;
create policy "flavors_insert_provisional"
  on public.flavors for insert to authenticated
  with check (catalog_status = 'provisional' and created_by = auth.uid());

drop policy if exists "flavors_update_provisional" on public.flavors;

drop policy if exists "flavor_requests_select_authenticated" on public.flavor_requests;
create policy "flavor_requests_select_authenticated"
  on public.flavor_requests for select to authenticated using (auth.uid() is not null);

drop policy if exists "flavor_requests_insert_own" on public.flavor_requests;
create policy "flavor_requests_insert_own"
  on public.flavor_requests for insert to authenticated
  with check (auth.uid() = submitted_by);

drop policy if exists "flavor_requests_update_own" on public.flavor_requests;

drop policy if exists "check_ins_select_own" on public.check_ins;
create policy "check_ins_select_own"
  on public.check_ins for select to authenticated
  using (auth.uid() = member_id);

drop policy if exists "check_ins_insert_own" on public.check_ins;
create policy "check_ins_insert_own"
  on public.check_ins for insert to authenticated
  with check (auth.uid() = member_id);

drop policy if exists "check_ins_update_own" on public.check_ins;

drop function if exists public.list_global_photo_fingerprints();
create or replace function public.list_global_photo_fingerprints()
returns table (
  id uuid,
  photo_sha256 text,
  photo_phash text
)
language sql
security definer
set search_path = public
as $$
  select c.id, c.photo_sha256, c.photo_phash
  from public.check_ins as c;
$$;

revoke all on function public.list_global_photo_fingerprints() from public;
grant execute on function public.list_global_photo_fingerprints() to authenticated;

create or replace function public.create_provisional_flavor_request(
  p_flavor_id text,
  p_request_id uuid,
  p_brand_slug text,
  p_name text,
  p_series text,
  p_barcode text,
  p_accent_hex text
)
returns public.flavor_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_barcodes text[];
  v_row public.flavor_requests;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  v_barcodes := case
    when p_barcode is not null and p_barcode <> '' then array[p_barcode]
    else '{}'::text[]
  end;
  insert into public.flavors (
    id, brand_slug, name, series, default_volume_ml, caffeine_mg, sugar_g,
    color_hex, accent_hex, visual_cues, barcodes, catalog_status, created_by
  ) values (
    p_flavor_id, p_brand_slug, trim(p_name), p_series, 473, 150, 0,
    '#A3E635', p_accent_hex, 'Provisional flavor request for ' || trim(p_name), v_barcodes, 'provisional', v_uid
  );
  insert into public.flavor_requests (
    id, provisional_flavor_id, submitted_by, brand_slug, requested_name, series, barcode, status
  ) values (
    p_request_id, p_flavor_id, v_uid, p_brand_slug, trim(p_name), p_series, p_barcode, 'pending'
  )
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.create_provisional_flavor_request(text, uuid, text, text, text, text, text) from public;
grant execute on function public.create_provisional_flavor_request(text, uuid, text, text, text, text, text) to authenticated;

create or replace function public.merge_flavor_request(
  p_request_id uuid,
  p_target_flavor_id text
)
returns table (
  id uuid,
  provisional_flavor_id text,
  submitted_by uuid,
  brand_slug text,
  requested_name text,
  series text,
  barcode text,
  status text,
  merged_into_flavor_id text,
  created_at timestamptz,
  upgraded_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.flavor_requests;
  v_target public.flavors;
  v_upgraded integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into v_req
    from public.flavor_requests
    where public.flavor_requests.id = p_request_id
    for update;
  if not found then
    raise exception 'Flavor request not found' using errcode = 'P0002';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'Flavor request is already resolved' using errcode = 'P0001';
  end if;
  select * into v_target
    from public.flavors
    where public.flavors.id = p_target_flavor_id and catalog_status = 'canonical';
  if not found then
    raise exception 'Target canonical flavor not found' using errcode = 'P0002';
  end if;

  update public.flavors
    set catalog_status = 'merged', merged_into_flavor_id = v_target.id
    where public.flavors.id = v_req.provisional_flavor_id;

  update public.flavor_requests
    set status = 'merged', merged_into_flavor_id = v_target.id
    where public.flavor_requests.id = v_req.id
    returning * into v_req;

  update public.check_ins
    set flavor_id = v_target.id,
        brand_slug = v_target.brand_slug,
        off_brand = (v_target.brand_slug <> 'monster'),
        status = 'verified'
    where flavor_id = v_req.provisional_flavor_id and status = 'pending_flavor';
  get diagnostics v_upgraded = row_count;

  return query select
    v_req.id, v_req.provisional_flavor_id, v_req.submitted_by, v_req.brand_slug,
    v_req.requested_name, v_req.series, v_req.barcode, v_req.status,
    v_req.merged_into_flavor_id, v_req.created_at, v_upgraded;
end;
$$;

revoke all on function public.merge_flavor_request(uuid, text) from public;
grant execute on function public.merge_flavor_request(uuid, text) to authenticated;

insert into storage.buckets (id, name, public)
values ('check-in-photos', 'check-in-photos', false)
on conflict (id) do nothing;

drop policy if exists "check_in_photos_select_authenticated" on storage.objects;
create policy "check_in_photos_select_authenticated"
  on storage.objects for select to authenticated
  using (bucket_id = 'check-in-photos' and auth.uid() is not null);

drop policy if exists "check_in_photos_insert_own" on storage.objects;
create policy "check_in_photos_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'check-in-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
