-- Keep upcoming fixtures/events. Purge finished dated calendar items after 14 days.
-- Recurring training templates, categories, venues, news, and social posts are retained.
begin;

create table private.sports_retention_clock (
  singleton boolean primary key default true check (singleton),
  last_run_at timestamptz not null default now()
);
revoke all on private.sports_retention_clock from public, anon, authenticated;
insert into private.sports_retention_clock(singleton,last_run_at) values(true,now())
on conflict(singleton) do nothing;

create or replace function public.prune_old_matches()
returns void language plpgsql security definer set search_path='' as $$
declare last_run timestamptz;
begin
  if not pg_try_advisory_xact_lock(290926001) then return; end if;
  select last_run_at into last_run from private.sports_retention_clock where singleton for update;
  if last_run is null or last_run > now()-interval '14 days' then return; end if;
  update private.sports_retention_clock set last_run_at=now() where singleton;

  -- Delete old dated calendar records first; private details cascade with their source.
  delete from public.events where start_date < now()-interval '14 days';
  delete from public.sports_activities where date < (now() at time zone 'America/Costa_Rica')::date-14;
  delete from public.matches where match_date < now()-interval '14 days';

  -- Keep import evidence while any surviving calendar item still references it.
  delete from public.schedule_imports i
  where i.created_at < now()-interval '14 days'
    and not exists(select 1 from public.activity_private_details d where d.source_import_id=i.id);
end $$;
revoke all on function public.prune_old_matches() from public,anon,authenticated;

create or replace function public.save_schedule_import_draft(p_import_id uuid,p_entries jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 1 and 100
    or pg_column_size(p_entries)>262144 then raise exception 'El borrador excede 100 actividades o 256 KiB.'; end if;
  update public.schedule_imports set reviewed_entries=p_entries,updated_at=now()
    where id=p_import_id and status='review';
  if not found then raise exception 'El borrador no existe o ya fue importado.'; end if;
end $$;
revoke all on function public.save_schedule_import_draft(uuid,jsonb) from public,anon;
grant execute on function public.save_schedule_import_draft(uuid,jsonb) to authenticated;

create or replace function public.clear_schedule_import_draft(p_import_id uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  update public.schedule_imports set reviewed_entries=null,updated_at=now()
    where id=p_import_id and status='review';
  if not found then raise exception 'El borrador no existe o ya fue importado.'; end if;
end $$;
revoke all on function public.clear_schedule_import_draft(uuid) from public,anon;
grant execute on function public.clear_schedule_import_draft(uuid) to authenticated;

-- pg_cron wakes daily; the locked DB clock runs the purge once per exact 14-day interval.
do $$ declare job record; begin
  if to_regclass('cron.job') is null then raise exception 'pg_cron is required for biweekly sports retention.'; end if;
  for job in execute 'select jobid from cron.job where jobname in (''prune-old-matches'',''prune-old-sports-history'')' loop
    perform cron.unschedule(job.jobid);
  end loop;
  perform cron.schedule('prune-old-sports-history','0 6 * * *','select public.prune_old_matches()');
end $$;

commit;
