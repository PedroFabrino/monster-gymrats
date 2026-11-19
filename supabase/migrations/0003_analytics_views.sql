-- 0003_analytics_views.sql: Global Flavor count aggregation index and privacy-safe RPC

create index if not exists idx_check_ins_verified_brand_consumed
  on public.check_ins (off_brand, consumed_at desc)
  where status = 'verified';

create or replace function public.list_global_flavor_counts(
  p_window text default 'all',
  p_off_brand boolean default false
)
returns table (
  flavor_id text,
  check_in_count bigint
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_since timestamptz;
begin
  if p_window not in ('all', 'year', 'month', 'week') then
    raise exception 'Invalid analytics window' using errcode = '22023';
  end if;

  v_since := case p_window
    when 'year' then v_now - interval '365 days'
    when 'month' then v_now - interval '30 days'
    when 'week' then v_now - interval '7 days'
    else null
  end;

  return query
    select
      c.flavor_id,
      count(*)::bigint as check_in_count
    from public.check_ins as c
    inner join public.flavors as f
      on f.id = c.flavor_id
    where c.status = 'verified'
      and f.catalog_status = 'canonical'
      and c.off_brand = p_off_brand
      and (v_since is null or (c.consumed_at >= v_since and c.consumed_at <= v_now + interval '5 minutes'))
    group by c.flavor_id
    order by check_in_count desc, c.flavor_id asc;
end;
$$;

revoke all on function public.list_global_flavor_counts(text, boolean) from public;
grant execute on function public.list_global_flavor_counts(text, boolean) to anon, authenticated;
