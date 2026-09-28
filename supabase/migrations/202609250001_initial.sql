-- Corazón Moraviano: public content is readable; only approved users may edit it.
-- Run once on a new Supabase project; roll back all setup if any statement fails.
begin;

create extension if not exists pgcrypto;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = (select auth.uid()));
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create table if not exists public.venues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  address text,
  google_maps_url text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  short_description text,
  description text,
  age_range text,
  division text,
  coach text,
  cover_image text,
  display_order integer not null default 0 check (display_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.training_schedules (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  venue_id uuid references public.venues(id) on delete set null,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null check (end_time > start_time),
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  venue_id uuid references public.venues(id) on delete set null,
  opponent_name text not null check (length(trim(opponent_name)) >= 2),
  opponent_logo text,
  competition text,
  match_date timestamptz not null,
  home_or_away text not null default 'home' check (home_or_away in ('home','away')),
  our_score smallint check (our_score between 0 and 5),
  opponent_score smallint check (opponent_score between 0 and 5),
  status text not null default 'scheduled' check (status in ('scheduled','live','finished','postponed','cancelled')),
  stream_url text,
  external_url text,
  notes text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint paired_scores check ((our_score is null) = (opponent_score is null)),
  constraint finished_has_score check (status <> 'finished' or our_score is not null)
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) >= 2),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  short_description text,
  description text,
  cover_image text,
  start_date timestamptz not null,
  end_date timestamptz check (end_date is null or end_date >= start_date),
  venue_id uuid references public.venues(id) on delete set null,
  registration_url text,
  external_url text,
  is_featured boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) >= 2),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  excerpt text,
  content text not null check (length(trim(content)) >= 2),
  cover_image text,
  category text,
  published_at timestamptz,
  is_featured boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('Instagram','Facebook','YouTube')),
  external_id text,
  post_url text not null check (post_url ~ '^https://'),
  media_url text,
  thumbnail_url text,
  caption text,
  media_type text not null default 'image' check (media_type in ('image','video','carousel')),
  published_at timestamptz,
  is_visible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, external_id)
);

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) >= 2),
  logo text,
  website_url text,
  category text,
  display_order integer not null default 0 check (display_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  name text not null,
  phone text,
  whatsapp_url text,
  instagram_url text,
  registration_url text,
  registration_open boolean not null default false,
  hero_image text,
  hero_image_alt text,
  about_text text,
  mission text,
  vision text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_order on public.categories(display_order) where is_active;
create index if not exists idx_schedules_category_day on public.training_schedules(category_id,weekday) where is_active;
create index if not exists idx_matches_date on public.matches(match_date desc) where is_published;
create index if not exists idx_matches_category_date on public.matches(category_id,match_date desc) where is_published;
create index if not exists idx_events_date on public.events(start_date) where is_published;
create index if not exists idx_news_date on public.news(published_at desc) where is_published;
create index if not exists idx_social_date on public.social_posts(published_at desc) where is_visible;
create index if not exists idx_sponsors_order on public.sponsors(display_order) where is_active;

do $$
declare table_name text;
begin
  foreach table_name in array array['venues','categories','training_schedules','matches','events','news','social_posts','sponsors','site_settings'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', table_name);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name);
  end loop;
end $$;

alter table public.admin_users enable row level security;
alter table public.venues enable row level security;
alter table public.categories enable row level security;
alter table public.training_schedules enable row level security;
alter table public.matches enable row level security;
alter table public.events enable row level security;
alter table public.news enable row level security;
alter table public.social_posts enable row level security;
alter table public.sponsors enable row level security;
alter table public.site_settings enable row level security;

-- The browser can only read its own admin membership; membership changes use trusted SQL.
revoke all on public.admin_users from public, anon, authenticated;
grant select on public.admin_users to authenticated;
create policy admin_users_read_own on public.admin_users for select to authenticated using (user_id = (select auth.uid()));

-- Public reads are gated by visibility. Editing needs an authenticated admin.
do $$
declare table_name text;
begin
  foreach table_name in array array['venues','categories','training_schedules','matches','events','news','social_posts','sponsors','site_settings'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to anon, authenticated', table_name);
    execute format('grant insert, update, delete on public.%I to authenticated', table_name);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_admin()))', table_name || '_admin_select', table_name);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.is_admin()))', table_name || '_admin_insert', table_name);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', table_name || '_admin_update', table_name);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.is_admin()))', table_name || '_admin_delete', table_name);
  end loop;
end $$;

create policy venues_public_read on public.venues for select to anon, authenticated using (is_active);
create policy categories_public_read on public.categories for select to anon, authenticated using (is_active);
create policy schedules_public_read on public.training_schedules for select to anon, authenticated using (
  is_active and exists (select 1 from public.categories c where c.id = category_id and c.is_active)
);
create policy matches_public_read on public.matches for select to anon, authenticated using (is_published);
create policy events_public_read on public.events for select to anon, authenticated using (is_published);
create policy news_public_read on public.news for select to anon, authenticated using (is_published);
create policy social_public_read on public.social_posts for select to anon, authenticated using (is_visible);
create policy sponsors_public_read on public.sponsors for select to anon, authenticated using (is_active);
create policy settings_public_read on public.site_settings for select to anon, authenticated using (true);

-- Club-owned, public media. Only verified admins can change objects.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('club-media','club-media',true,5242880,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy club_media_admin_select on storage.objects for select to authenticated
using (bucket_id = 'club-media' and (select private.is_admin()));
create policy club_media_admin_insert on storage.objects for insert to authenticated
with check (bucket_id = 'club-media' and (select private.is_admin()));
create policy club_media_admin_update on storage.objects for update to authenticated
using (bucket_id = 'club-media' and (select private.is_admin()))
with check (bucket_id = 'club-media' and (select private.is_admin()));
create policy club_media_admin_delete on storage.objects for delete to authenticated
using (bucket_id = 'club-media' and (select private.is_admin()));

-- Only categories and official contact supplied/observed at delivery time.
insert into public.categories(name,slug,division,display_order)
values ('U13 Femenino','u13-femenino','Femenino',0),
       ('U15 Femenino','u15-femenino','Femenino',1),
       ('U17 Femenino','u17-femenino','Femenino',2),
       ('U19 Femenino','u19-femenino','Femenino',3),
       ('U15 Masculino','u15-masculino','Masculino',4),
       ('U17 Masculino','u17-masculino','Masculino',5),
       ('U19 Masculino','u19-masculino','Masculino',6),
       ('Liga de Ascenso','liga-de-ascenso','Masculino',7)
on conflict (slug) do nothing;

insert into public.site_settings(name,phone,whatsapp_url,instagram_url,registration_url,registration_open,about_text)
values (
  'Corazón Moraviano','+506 8897-5052','https://wa.me/50688975052',
  'https://www.instagram.com/advcorazonmoraviano/',
  'https://docs.google.com/forms/d/e/1FAIpQLSc7UqUXyKLNDdnB4-upx0iv2uQNEx6h2VBcSyTGCi4tOszvbw/viewform?usp=header',
  false,
  'Voleibol es nuestra pasión. La vivimos con respeto, dedicación, responsabilidad y compromiso.'
)
on conflict (singleton) do nothing;

commit;
