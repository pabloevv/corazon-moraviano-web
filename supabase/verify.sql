-- Read-only checks after applying migrations in the Supabase SQL Editor.
-- Expected: 18 tables with RLS enabled and policies present after all migrations.
with expected(name) as (
  values ('admin_users'), ('admin_requests'), ('venues'), ('categories'), ('training_schedules'),
         ('matches'), ('events'), ('news'), ('social_posts'), ('sponsors'), ('staff_members'), ('registration_forms'), ('site_settings'), ('external_venues'), ('sports_activities'), ('activity_private_details'), ('schedule_imports'), ('category_aliases')
)
select e.name as table_name,
       c.oid is not null as exists,
       coalesce(c.relrowsecurity, false) as rls_enabled,
       (select count(*) from pg_policies p
        where p.schemaname = 'public' and p.tablename = e.name) as policies
from expected e
left join pg_class c on c.relname = e.name
  and c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
order by e.name;

-- Initial content: 8 categories and 1 settings row.
select 'categories' as content, count(*) as rows from public.categories
union all
select 'site_settings', count(*) from public.site_settings;

-- Expected: public bucket, 5 MB limit, four image MIME types.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets where id in ('club-media','schedule-sources');

-- Expected: SELECT, INSERT, UPDATE, DELETE restricted to authenticated admins.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname like 'club_media_admin_%'
order by cmd;

-- Dated sports history is pruned after 14 days, on a biweekly database clock.
select last_run_at, last_run_at + interval '14 days' as next_purge_after
from private.sports_retention_clock where singleton;
select jobname, schedule, command, active from cron.job where jobname = 'prune-old-sports-history';
select to_regprocedure('public.save_schedule_import_draft(uuid,jsonb)') as save_import_draft,
       to_regprocedure('public.clear_schedule_import_draft(uuid)') as clear_import_draft,
       to_regprocedure('public.prune_old_matches()') as purge_function;

-- Anonymous browsing should see the initial public categories/settings.
-- The temporary role change is rolled back; this makes no data changes.
begin;
set local role anon;
select count(*) as publicly_visible_categories from public.categories;
select name from public.site_settings;
select count(*) as publicly_visible_registration_forms from public.registration_forms;
rollback;

-- Storage is separate from the 500 MB database budget.
select pg_size_pretty(pg_database_size(current_database())) as database_size;
select count(*) as imports, pg_size_pretty(coalesce(sum(pg_column_size(extraction)),0)::bigint) as extraction_bytes from public.schedule_imports;
