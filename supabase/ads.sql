-- إعلانات الموقع. شغّله في Supabase SQL Editor (آمن لو اتشغل أكتر من مرة).
create table if not exists public.wm_ads (
  id uuid primary key default gen_random_uuid(),
  slot text not null check (slot in ('top', 'middle', 'bottom')),
  title text not null default '',
  image_url text not null check (image_url ~* '^https?://'),
  link_url text not null check (link_url ~* '^https?://'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.wm_ads enable row level security;
revoke all on public.wm_ads from public, anon, authenticated;
grant select on public.wm_ads to anon;
grant select, insert, update, delete on public.wm_ads to authenticated;
drop policy if exists "Anyone reads active ads" on public.wm_ads;
create policy "Anyone reads active ads" on public.wm_ads
  for select to anon, authenticated using (is_active);
drop policy if exists "Admins manage ads" on public.wm_ads;
create policy "Admins manage ads" on public.wm_ads
  for all to authenticated using (public.wm_is_admin()) with check (public.wm_is_admin());
