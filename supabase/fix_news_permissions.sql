-- Repair public news reads and administrator-only news writes.
-- Apply after supabase.sql, fix_database.sql (if needed), and news_aggregator.sql.
-- This migration changes grants and RLS policies only; it does not alter rows.

do $$
declare
  missing_tables text;
  existing_policy record;
begin
  select string_agg(required.table_name, ', ' order by required.table_name)
    into missing_tables
  from (values
    ('wm_categories'),
    ('wm_news_articles'),
    ('wm_news_stats')
  ) as required(table_name)
  where to_regclass(format('public.%I', required.table_name)) is null;

  if missing_tables is not null then
    raise exception 'Missing Z MEDIA news tables: %. Apply supabase.sql first.', missing_tables;
  end if;
  if to_regprocedure('public.wm_is_admin(uuid)') is null then
    raise exception 'Z MEDIA authorization function is missing. Apply supabase.sql first.';
  end if;

  -- Remove any stale permissive policies so public write access cannot survive
  -- alongside the intended administrator-only policies.
  for existing_policy in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('wm_categories', 'wm_news_articles')
  loop
    execute format(
      'drop policy %I on public.%I',
      existing_policy.policyname,
      existing_policy.tablename
    );
  end loop;
end;
$$;

alter table public.wm_categories enable row level security;
alter table public.wm_news_articles enable row level security;

create policy "Anyone reads categories" on public.wm_categories
  for select to anon, authenticated
  using (true);
create policy "Admins manage categories" on public.wm_categories
  for all to authenticated
  using (public.wm_is_admin())
  with check (public.wm_is_admin());

create policy "Published news is public" on public.wm_news_articles
  for select to anon, authenticated
  using (status = 'published' or public.wm_is_admin());
create policy "Admins manage news" on public.wm_news_articles
  for all to authenticated
  using (public.wm_is_admin())
  with check (public.wm_is_admin());

grant usage on schema public to anon, authenticated;

revoke all on table public.wm_categories, public.wm_news_articles
  from public, anon, authenticated;
grant select on table public.wm_categories, public.wm_news_articles
  to anon, authenticated;
grant insert, update, delete on table public.wm_categories, public.wm_news_articles
  to authenticated;
grant usage on sequence public.wm_categories_id_seq to authenticated;

-- The public-facing statistics view contains aggregates for published articles.
revoke all on table public.wm_news_stats from public, anon, authenticated;
grant select on table public.wm_news_stats to anon, authenticated;

-- External feeds are private admin configuration, not public news content.
do $$
declare
  existing_policy record;
begin
  if to_regclass('public.wm_external_feeds') is null then
    return;
  end if;

  alter table public.wm_external_feeds enable row level security;
  for existing_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'wm_external_feeds'
  loop
    execute format(
      'drop policy %I on public.wm_external_feeds',
      existing_policy.policyname
    );
  end loop;

  create policy "Admins manage external feeds" on public.wm_external_feeds
    for all to authenticated
    using (public.wm_is_admin())
    with check (public.wm_is_admin());

  revoke all on table public.wm_external_feeds from public, anon, authenticated;
  grant select, insert, update, delete on table public.wm_external_feeds to authenticated;
end;
$$;
