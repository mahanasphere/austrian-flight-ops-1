alter table public.site_season add column if not exists alliance_enabled boolean not null default false;
alter policy public_partners on public.alliance_partners using (visible and exists (select 1 from public.site_season s where s.id = true and s.alliance_enabled));
