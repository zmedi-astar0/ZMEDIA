-- Additive news aggregator migration. Run after supabase.sql.

create table if not exists public.wm_external_feeds (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  source_name text not null check (char_length(source_name) between 1 and 120),
  url text not null unique,
  category text not null default 'World',
  language text not null default 'en',
  is_active boolean not null default false,
  last_fetched_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

alter table public.wm_news_articles
  add column if not exists source_url text,
  add column if not exists summary text,
  add column if not exists image_url text,
  add column if not exists source_name text,
  add column if not exists category text,
  add column if not exists is_external boolean not null default false;

create unique index if not exists wm_news_external_source_url_unique
  on public.wm_news_articles (source_url);
create index if not exists wm_news_external_category_published_idx
  on public.wm_news_articles (category_id, published_at desc)
  where is_external and status = 'published';

alter table public.wm_external_feeds enable row level security;
drop policy if exists "Admins manage external feeds" on public.wm_external_feeds;
create policy "Admins manage external feeds" on public.wm_external_feeds
  for all to authenticated using (public.wm_is_admin())
  with check (public.wm_is_admin());
grant select, insert, update, delete on public.wm_external_feeds to authenticated;

-- Existing internal news comments keep their current permissions; external
-- articles are excluded even for administrators.
drop policy if exists "Authenticated users add comments" on public.wm_news_comments;
create policy "Authenticated users add comments" on public.wm_news_comments
  for insert to authenticated with check (
    author_id = auth.uid()
    and public.wm_is_active()
    and public.wm_has_current_legal_consent()
    and not exists (
      select 1 from public.wm_news_articles n
      where n.id = article_id and n.is_external
    )
    and (public.wm_is_admin() or exists (
      select 1 from public.wm_news_articles n
      where n.id = article_id and n.status = 'published'
    ))
    and (parent_id is null or exists (
      select 1 from public.wm_news_comments parent
      where parent.id = public.wm_news_comments.parent_id
        and parent.article_id = public.wm_news_comments.article_id
        and parent.parent_id is null
    ))
  );

insert into public.wm_external_feeds
  (name, source_name, url, category, language, is_active)
values
  ('BBC News World', 'BBC News', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'World', 'en', false),
  ('Al Jazeera English', 'Al Jazeera', 'https://www.aljazeera.com/xml/rss/all.xml', 'World', 'en', false)
on conflict (url) do nothing;
