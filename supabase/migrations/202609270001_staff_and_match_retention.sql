-- Apply after 202609250001_initial.sql on the existing Supabase project.
begin;

create table if not exists public.staff_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  role text not null check (length(trim(role)) between 2 and 120),
  experience text check (experience is null or length(experience) <= 2000),
  qualifications text check (qualifications is null or length(qualifications) <= 2000),
  bio text check (bio is null or length(bio) <= 3000),
  photo_url text,
  display_order integer not null default 0 check (display_order >= 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_staff_members_order on public.staff_members(display_order) where is_active;
create trigger set_updated_at before update on public.staff_members
  for each row execute function public.set_updated_at();

alter table public.staff_members enable row level security;
revoke all on public.staff_members from public, anon, authenticated;
grant select on public.staff_members to anon, authenticated;
grant insert, update, delete on public.staff_members to authenticated;
create policy staff_members_public_read on public.staff_members for select to anon, authenticated using (is_active);
create policy staff_members_admin_select on public.staff_members for select to authenticated using ((select private.is_admin()));
create policy staff_members_admin_insert on public.staff_members for insert to authenticated with check ((select private.is_admin()));
create policy staff_members_admin_update on public.staff_members for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy staff_members_admin_delete on public.staff_members for delete to authenticated using ((select private.is_admin()));

-- Past fixtures and their scores stop being public at exactly 120 days.
drop policy if exists matches_public_read on public.matches;
create policy matches_public_read on public.matches for select to anon, authenticated
  using (is_published and match_date >= now() - interval '120 days');

-- Remove expired rows, including drafts, so they do not consume database storage.
create or replace function public.prune_old_matches()
returns void language sql security invoker set search_path = '' as $$
  delete from public.matches where match_date < now() - interval '120 days';
$$;
revoke all on function public.prune_old_matches() from public, anon, authenticated;

delete from public.matches where match_date < now() - interval '120 days';

-- Supabase pg_cron executes this as the migration owner each morning (UTC).
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('prune-old-matches', '0 6 * * *', 'select public.prune_old_matches()');

commit;
