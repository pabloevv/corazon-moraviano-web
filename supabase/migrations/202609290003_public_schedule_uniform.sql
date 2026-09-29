begin;

alter table public.sports_activities add column if not exists uniform text check (length(uniform) <= 250);
alter table public.matches add column if not exists uniform text check (length(uniform) <= 250);

update public.sports_activities a set uniform=d.uniform
from public.activity_private_details d where d.activity_id=a.id and a.uniform is distinct from d.uniform;
update public.matches m set uniform=d.uniform
from public.activity_private_details d where d.match_id=m.id and m.uniform is distinct from d.uniform;

-- Existing save RPCs write coordination details. Mirror only uniform into the
-- published entity; call times, coaches and notes remain private.
create or replace function private.publish_schedule_uniform()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='DELETE' then
    if old.activity_id is not null then update public.sports_activities set uniform=null where id=old.activity_id; end if;
    if old.match_id is not null then update public.matches set uniform=null where id=old.match_id; end if;
    return old;
  end if;
  if new.activity_id is not null then update public.sports_activities set uniform=new.uniform where id=new.activity_id; end if;
  if new.match_id is not null then update public.matches set uniform=new.uniform where id=new.match_id; end if;
  return new;
end $$;

drop trigger if exists publish_schedule_uniform on public.activity_private_details;
create trigger publish_schedule_uniform after insert or update or delete on public.activity_private_details
for each row execute function private.publish_schedule_uniform();

create or replace view public.sports_calendar with (security_invoker=true) as
select a.id,case when a.type='training' then 'training' else 'activity' end::text as source,a.type as activity_type,
  a.title,a.category_id,a.date as activity_date,a.start_time,a.end_time,a.status,
  coalesce(v.name,x.name) as venue_name,coalesce(v.address,x.address) as venue_address,
  coalesce(v.google_maps_url,x.google_maps_url) as google_maps_url,a.court,null::text as opponent_name,a.uniform
from public.sports_activities a left join public.venues v on v.id=a.venue_id left join public.external_venues x on x.id=a.external_venue_id where a.is_published
union all
select m.id,'match','match','Corazón Moraviano vs. '||m.opponent_name,m.category_id,
  (m.match_date at time zone 'America/Costa_Rica')::date,(m.match_date at time zone 'America/Costa_Rica')::time,m.end_time,m.status,
  coalesce(v.name,x.name),coalesce(v.address,x.address),coalesce(v.google_maps_url,x.google_maps_url),m.court,m.opponent_name,m.uniform
from public.matches m left join public.venues v on v.id=m.venue_id left join public.external_venues x on x.id=m.external_venue_id where m.is_published
union all
select e.id,'event','other',e.title,null::uuid,(e.start_date at time zone 'America/Costa_Rica')::date,
  (e.start_date at time zone 'America/Costa_Rica')::time,(e.end_date at time zone 'America/Costa_Rica')::time,'scheduled',
  v.name,v.address,v.google_maps_url,null::text,null::text,null::text
from public.events e left join public.venues v on v.id=e.venue_id where e.is_published;

commit;
