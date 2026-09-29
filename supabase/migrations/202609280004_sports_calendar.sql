-- Additive sports planning. Existing records remain intact. No AI execution in cron.
begin;

-- The earlier retention job contradicts historical preservation: retire it safely.
do $$ declare job record; begin
  if to_regclass('cron.job') is not null then
    for job in execute 'select jobid from cron.job where jobname = ''prune-old-matches''' loop
      perform cron.unschedule(job.jobid);
    end loop;
  end if;
end $$;
create or replace function public.prune_old_matches() returns void language plpgsql security invoker set search_path = '' as $$ begin return; end $$;
revoke all on function public.prune_old_matches() from public, anon, authenticated;

create table public.external_venues (
  id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) between 2 and 160),
  address text check (length(address) <= 1000), province text check (length(province) <= 80), canton text check (length(canton) <= 80),
  google_maps_url text check (google_maps_url is null or (length(google_maps_url) <= 2000 and google_maps_url ~ '^https://')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index external_venues_name on public.external_venues(lower(name));
alter table public.matches add column external_venue_id uuid references public.external_venues(id) on delete set null;
alter table public.matches add column best_of smallint not null default 5 check (best_of in (3,5));
alter table public.matches add column set_scores jsonb not null default '[]' check (jsonb_typeof(set_scores) = 'array' and jsonb_array_length(set_scores) <= 5);
alter table public.matches add column court text check (length(court) <= 200);
alter table public.matches add column end_time time;
alter table public.matches drop constraint matches_home_or_away_check;
alter table public.matches add constraint matches_home_or_away_check check (home_or_away in ('home','away','neutral'));
alter table public.social_posts add column display_order integer not null default 0 check (display_order >= 0);
create or replace function private.validate_instagram_post() returns trigger language plpgsql set search_path='' as $$
declare shortcode text;
begin
  if new.platform='Instagram' then
    shortcode:=substring(new.post_url from '^https://(?:www\.)?instagram\.com/(?:p|reel|tv)/([A-Za-z0-9_-]+)/?(?:[?#].*)?$');
    if shortcode is null then raise exception 'Use la URL pública HTTPS de una publicación, reel o video de Instagram.'; end if;
    new.external_id:=shortcode;
  end if;
  return new;
end $$;
create trigger validate_instagram_post before insert or update on public.social_posts for each row execute function private.validate_instagram_post();

create table public.sports_activities (
  id uuid primary key default gen_random_uuid(), type text not null check (type in ('training','other')),
  title text not null check (length(trim(title)) between 2 and 200),
  category_id uuid references public.categories(id) on delete set null,
  date date not null, start_time time, end_time time,
  venue_id uuid references public.venues(id) on delete set null,
  external_venue_id uuid references public.external_venues(id) on delete set null,
  court text check (length(court) <= 200), competition text check (length(competition) <= 250),
  status text not null default 'scheduled' check (status in ('scheduled','live','finished','postponed','cancelled')),
  is_published boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (venue_id is null or external_venue_id is null),
  check (end_time is null or (start_time is not null and end_time > start_time))
);
create index sports_activities_date_category on public.sports_activities(date,category_id);
create index matches_admin_date_category on public.matches(match_date,category_id);
create table public.category_aliases (
  id uuid primary key default gen_random_uuid(), alias text not null unique check (length(trim(alias)) between 2 and 160),
  category_id uuid not null references public.categories(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index category_aliases_normalized on public.category_aliases(lower(regexp_replace(alias,'[^[:alnum:]]','','g')));

create table public.schedule_imports (
  id uuid primary key default gen_random_uuid(), created_by uuid references auth.users(id) on delete set null,
  storage_path text not null unique check (length(storage_path) <= 200),
  status text not null default 'processing' check (status in ('processing','review','committed','failed')),
  extraction jsonb check (extraction is null or (jsonb_typeof(extraction) = 'object' and pg_column_size(extraction) <= 262144)),
  reviewed_entries jsonb check (reviewed_entries is null or (jsonb_typeof(reviewed_entries) = 'array' and pg_column_size(reviewed_entries) <= 262144)),
  error_message text check (length(error_message) <= 1000), processor text check (length(processor) <= 100),
  summary jsonb check (summary is null or pg_column_size(summary) <= 4096),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), committed_at timestamptz
);
create index schedule_imports_created on public.schedule_imports(created_at);
create table public.activity_private_details (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid unique references public.sports_activities(id) on delete cascade,
  match_id uuid unique references public.matches(id) on delete cascade,
  call_time time, coaches text[] not null default '{}', notes text check (length(notes) <= 3000),
  uniform text check (length(uniform) <= 250), source_import_id uuid references public.schedule_imports(id) on delete restrict,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((activity_id is null) <> (match_id is null)), check (cardinality(coaches) <= 15 and octet_length(coaches::text) <= 4000)
);

do $$ declare tab text; begin
  foreach tab in array array['external_venues','sports_activities','category_aliases','schedule_imports','activity_private_details'] loop
    execute format('alter table public.%I enable row level security',tab);
    execute format('revoke all on public.%I from public,anon,authenticated',tab);
    execute format('grant select on public.%I to authenticated',tab);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.is_admin()))',tab||'_admin_select',tab);
    if tab <> 'schedule_imports' then
      execute format('grant insert,update,delete on public.%I to authenticated',tab);
      execute format('create policy %I on public.%I for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))',tab||'_admin_write',tab);
    end if;
    if tab <> 'category_aliases' then
      execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',tab);
    end if;
  end loop;
end $$;
grant select on public.external_venues,public.sports_activities to anon;
create policy sports_activities_public_read on public.sports_activities for select to anon,authenticated using (is_published);
create policy external_venues_public_read on public.external_venues for select to anon,authenticated using (
  exists(select 1 from public.matches m where m.external_venue_id = external_venues.id and m.is_published)
  or exists(select 1 from public.sports_activities a where a.external_venue_id = external_venues.id and a.is_published)
);

-- Private, immutable source images; no base64 or image bytes in Postgres.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('schedule-sources','schedule-sources',false,2097152,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy schedule_sources_read on storage.objects for select to authenticated
using(bucket_id='schedule-sources' and (select private.is_admin()));
create or replace function private.schedule_storage_available() returns boolean language sql stable security definer set search_path='' as $$
  select count(*) < 200 from storage.objects where bucket_id='schedule-sources';
$$;
revoke all on function private.schedule_storage_available() from public,anon;
grant execute on function private.schedule_storage_available() to authenticated;
create policy schedule_sources_insert on storage.objects for insert to authenticated with check (
  bucket_id='schedule-sources' and (select private.is_admin()) and split_part(name,'/',1)=(select auth.uid())::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(png|jpe?g|webp)$' and (select private.schedule_storage_available())
);
-- An unused upload may be removed; retained source evidence cannot be deleted through the browser.
create policy schedule_sources_delete_unused on storage.objects for delete to authenticated using (
  bucket_id='schedule-sources' and (select private.is_admin())
  and not exists(select 1 from public.schedule_imports i where i.storage_path=storage.objects.name)
);

create or replace function private.validate_match_result() returns trigger language plpgsql set search_path='' as $$
declare target integer; item jsonb; ours integer; theirs integer; won integer:=0; lost integer:=0; i integer:=0; point_target integer; count_sets integer;
begin
  if new.venue_id is not null and new.external_venue_id is not null then raise exception 'Seleccione una única sede.'; end if;
  if new.home_or_away='home' and new.external_venue_id is not null then raise exception 'Un partido local debe utilizar una sede del club.'; end if;
  if new.end_time is not null and new.end_time <= (new.match_date at time zone 'America/Costa_Rica')::time then raise exception 'La finalización debe ser posterior al inicio.'; end if;
  target := (new.best_of+1)/2;
  if (new.our_score is null) <> (new.opponent_score is null) then raise exception 'Ingrese ambos marcadores.'; end if;
  if new.status in ('scheduled','postponed','cancelled') and new.our_score is not null then raise exception 'Este estado no admite resultados.'; end if;
  if new.our_score is not null and (new.our_score>target or new.opponent_score>target) then raise exception 'El marcador supera el formato del partido.'; end if;
  if new.status='finished' and (new.our_score is null or new.our_score=new.opponent_score or greatest(new.our_score,new.opponent_score)<>target) then raise exception 'Un partido finalizado necesita un ganador y el número de sets requerido.'; end if;
  if new.status='live' and new.our_score is not null and greatest(new.our_score,new.opponent_score)>=target then raise exception 'El partido ya tiene ganador: seleccione Finalizado.'; end if;
  count_sets:=jsonb_array_length(new.set_scores);
  if count_sets>0 then
    if new.status not in ('live','finished') or new.our_score is null then raise exception 'Los sets requieren estado en curso/finalizado y marcador.'; end if;
    if count_sets>new.best_of then raise exception 'Demasiados sets.'; end if;
    for item in select value from jsonb_array_elements(new.set_scores) loop
      i:=i+1;
      if jsonb_typeof(item)<>'object' or not coalesce(item->>'ours' ~ '^\d{1,3}$',false) or not coalesce(item->>'theirs' ~ '^\d{1,3}$',false) then raise exception 'Puntos de set inválidos.'; end if;
      ours:=(item->>'ours')::integer; theirs:=(item->>'theirs')::integer;
      if greatest(ours,theirs)>99 then raise exception 'El máximo admitido es 99 puntos por set.'; end if;
      if won>=target or lost>=target then raise exception 'No puede haber sets después del ganador.'; end if;
      point_target:=case when i=new.best_of then 15 else 25 end;
      if greatest(ours,theirs)<point_target or abs(ours-theirs)<2
        or (greatest(ours,theirs)>point_target and abs(ours-theirs)<>2) then raise exception 'Ingrese únicamente sets completos: 25 puntos (15 decisivo), diferencia de dos.'; end if;
      if ours>theirs then won:=won+1; else lost:=lost+1; end if;
    end loop;
    if won<>new.our_score or lost<>new.opponent_score then raise exception 'Los sets individuales no coinciden con el marcador.'; end if;
  end if;
  return new;
end $$;
create trigger validate_match_result before insert or update on public.matches for each row execute function private.validate_match_result();

-- Verify public scheduling and call times even for writes made outside the UI.
alter table public.sports_activities add constraint published_activity_complete check (
  not is_published or (category_id is not null and start_time is not null and (venue_id is not null or external_venue_id is not null))
);
create or replace function private.validate_activity_call() returns trigger language plpgsql security definer set search_path='' as $$
declare detail public.activity_private_details; actual_start time;
begin
  if tg_table_name='activity_private_details' then select * into detail from public.activity_private_details where id=new.id;
  elsif tg_table_name='matches' then select * into detail from public.activity_private_details where match_id=new.id;
  else select * into detail from public.activity_private_details where activity_id=new.id; end if;
  if not found or detail.call_time is null then return null; end if;
  if detail.match_id is not null then select (match_date at time zone 'America/Costa_Rica')::time into actual_start from public.matches where id=detail.match_id;
  else select start_time into actual_start from public.sports_activities where id=detail.activity_id; end if;
  if detail.call_time>actual_start then raise exception 'La convocatoria no puede ser posterior al inicio.'; end if;
  return null;
end $$;
create constraint trigger check_activity_call after insert or update on public.activity_private_details deferrable initially deferred for each row execute function private.validate_activity_call();
create constraint trigger check_match_call after update on public.matches deferrable initially deferred for each row execute function private.validate_activity_call();
create constraint trigger check_training_call after update on public.sports_activities deferrable initially deferred for each row execute function private.validate_activity_call();

-- RLS is evaluated as the reader. Only deliberately public fields appear here.
create view public.sports_calendar with (security_invoker=true) as
select a.id,case when a.type='training' then 'training' else 'activity' end::text as source,a.type as activity_type,
  a.title,a.category_id,a.date as activity_date,a.start_time,a.end_time,a.status,
  coalesce(v.name,x.name) as venue_name,coalesce(v.address,x.address) as venue_address,
  coalesce(v.google_maps_url,x.google_maps_url) as google_maps_url,a.court,null::text as opponent_name
from public.sports_activities a left join public.venues v on v.id=a.venue_id left join public.external_venues x on x.id=a.external_venue_id where a.is_published
union all
select m.id,'match','match','Corazón Moraviano vs. '||m.opponent_name,m.category_id,
  (m.match_date at time zone 'America/Costa_Rica')::date,(m.match_date at time zone 'America/Costa_Rica')::time,m.end_time,m.status,
  coalesce(v.name,x.name),coalesce(v.address,x.address),coalesce(v.google_maps_url,x.google_maps_url),m.court,m.opponent_name
from public.matches m left join public.venues v on v.id=m.venue_id left join public.external_venues x on x.id=m.external_venue_id where m.is_published
union all
select e.id,'event','other',e.title,null::uuid,(e.start_date at time zone 'America/Costa_Rica')::date,
  (e.start_date at time zone 'America/Costa_Rica')::time,(e.end_date at time zone 'America/Costa_Rica')::time,'scheduled',
  v.name,v.address,v.google_maps_url,null::text,null::text
from public.events e left join public.venues v on v.id=e.venue_id where e.is_published;
revoke all on public.sports_calendar from public;
grant select on public.sports_calendar to anon,authenticated;

-- Admin-controlled entry points keep related writes atomic.
create or replace function public.save_sports_activity(p_activity jsonb,p_private jsonb,p_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare result_id uuid:=coalesce(p_id,gen_random_uuid()); call_at time; start_at time;
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  if p_id is not null and not exists(select 1 from public.sports_activities where id=p_id) then raise exception 'Actividad inexistente.'; end if;
  call_at:=nullif(p_private->>'call_time','')::time; start_at:=nullif(p_activity->>'start_time','')::time;
  if call_at>start_at then raise exception 'La convocatoria no puede ser posterior al inicio.'; end if;
  insert into public.sports_activities(id,type,title,category_id,date,start_time,end_time,venue_id,external_venue_id,court,competition,status,is_published)
  values(result_id,p_activity->>'type',p_activity->>'title',nullif(p_activity->>'category_id','')::uuid,(p_activity->>'date')::date,start_at,
    nullif(p_activity->>'end_time','')::time,nullif(p_activity->>'venue_id','')::uuid,nullif(p_activity->>'external_venue_id','')::uuid,
    nullif(p_activity->>'court',''),nullif(p_activity->>'competition',''),coalesce(p_activity->>'status','scheduled'),coalesce((p_activity->>'is_published')::boolean,false))
  on conflict(id) do update set type=excluded.type,title=excluded.title,category_id=excluded.category_id,date=excluded.date,start_time=excluded.start_time,
    end_time=excluded.end_time,venue_id=excluded.venue_id,external_venue_id=excluded.external_venue_id,court=excluded.court,competition=excluded.competition,status=excluded.status,is_published=excluded.is_published;
  insert into public.activity_private_details(activity_id,call_time,coaches,notes,uniform)
  values(result_id,call_at,array(select jsonb_array_elements_text(coalesce(p_private->'coaches','[]'::jsonb))),nullif(p_private->>'notes',''),nullif(p_private->>'uniform',''))
  on conflict(activity_id) do update set call_time=excluded.call_time,coaches=excluded.coaches,notes=excluded.notes,uniform=excluded.uniform;
  return result_id;
end $$;
revoke all on function public.save_sports_activity(jsonb,jsonb,uuid) from public,anon;
grant execute on function public.save_sports_activity(jsonb,jsonb,uuid) to authenticated;

create or replace function public.save_match_with_venue(p_match jsonb,p_id uuid default null,p_external_venue jsonb default null,p_private jsonb default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare result_id uuid:=coalesce(p_id,gen_random_uuid()); external_id uuid; m public.matches;
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  if p_id is not null then select * into m from public.matches where id=p_id for update; if not found then raise exception 'Partido inexistente.'; end if; end if;
  external_id:=nullif(p_match->>'external_venue_id','')::uuid;
  if p_external_venue is not null and p_external_venue<>'null'::jsonb then
    if p_match->>'home_or_away' not in ('away','neutral') then raise exception 'La sede externa requiere condición visitante o neutral.'; end if;
    insert into public.external_venues(name,address,province,canton,google_maps_url)
      values(p_external_venue->>'name',nullif(p_external_venue->>'address',''),nullif(p_external_venue->>'province',''),nullif(p_external_venue->>'canton',''),nullif(p_external_venue->>'google_maps_url','')) returning id into external_id;
  end if;
  insert into public.matches(id,category_id,venue_id,external_venue_id,opponent_name,opponent_logo,competition,match_date,home_or_away,our_score,opponent_score,status,stream_url,external_url,notes,is_published,best_of,set_scores,court,end_time)
  values(result_id,nullif(p_match->>'category_id','')::uuid,nullif(p_match->>'venue_id','')::uuid,external_id,p_match->>'opponent_name',nullif(p_match->>'opponent_logo',''),nullif(p_match->>'competition',''),
    (p_match->>'match_date')::timestamptz,coalesce(p_match->>'home_or_away','home'),nullif(p_match->>'our_score','')::smallint,nullif(p_match->>'opponent_score','')::smallint,coalesce(p_match->>'status','scheduled'),
    nullif(p_match->>'stream_url',''),nullif(p_match->>'external_url',''),nullif(p_match->>'notes',''),coalesce((p_match->>'is_published')::boolean,false),coalesce((p_match->>'best_of')::smallint,5),coalesce(p_match->'set_scores','[]'::jsonb),nullif(p_match->>'court',''),nullif(p_match->>'end_time','')::time)
  on conflict(id) do update set category_id=excluded.category_id,venue_id=excluded.venue_id,external_venue_id=excluded.external_venue_id,opponent_name=excluded.opponent_name,opponent_logo=excluded.opponent_logo,competition=excluded.competition,
    match_date=excluded.match_date,home_or_away=excluded.home_or_away,our_score=excluded.our_score,opponent_score=excluded.opponent_score,status=excluded.status,stream_url=excluded.stream_url,external_url=excluded.external_url,
    notes=excluded.notes,is_published=excluded.is_published,best_of=excluded.best_of,set_scores=excluded.set_scores,court=excluded.court,end_time=excluded.end_time;
  if p_private is not null then
    if nullif(p_private->>'call_time','')::time > ((p_match->>'match_date')::timestamptz at time zone 'America/Costa_Rica')::time then raise exception 'La convocatoria no puede ser posterior al inicio.'; end if;
    insert into public.activity_private_details(match_id,call_time,coaches,notes,uniform)
    values(result_id,nullif(p_private->>'call_time','')::time,array(select jsonb_array_elements_text(coalesce(p_private->'coaches','[]'::jsonb))),nullif(p_private->>'notes',''),nullif(p_private->>'uniform',''))
    on conflict(match_id) do update set call_time=excluded.call_time,coaches=excluded.coaches,notes=excluded.notes,uniform=excluded.uniform;
  end if;
  return result_id;
end $$;
revoke all on function public.save_match_with_venue(jsonb,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.save_match_with_venue(jsonb,uuid,jsonb,jsonb) to authenticated;

-- OCR runs locally. This RPC records the reviewed source without any provider credentials.
create or replace function public.register_schedule_extraction(p_storage_path text,p_extraction jsonb)
returns public.schedule_imports language plpgsql security definer set search_path='' as $$
declare result public.schedule_imports;
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(280926004);
  if pg_database_size(current_database())>=450000000 then raise exception 'La base está cerca del límite de 500 MB. Revise el espacio antes de importar más horarios.'; end if;
  if split_part(p_storage_path,'/',1)<>auth.uid()::text then raise exception 'La imagen no pertenece a esta sesión.'; end if;
  if not exists(select 1 from storage.objects where bucket_id='schedule-sources' and name=p_storage_path) then raise exception 'Imagen no encontrada.'; end if;
  if jsonb_typeof(p_extraction) is distinct from 'object' or pg_column_size(p_extraction)>262144 then raise exception 'Extracción inválida o demasiado grande.'; end if;
  if jsonb_typeof(p_extraction->'entries') is distinct from 'array' then raise exception 'Faltan actividades.'; end if;
  if jsonb_array_length(p_extraction->'entries') not between 1 and 100 then raise exception 'Cantidad de actividades inválida.'; end if;
  select * into result from public.schedule_imports where storage_path=p_storage_path;
  if found then return result; end if;
  if (select count(*) from public.schedule_imports)>=200 then raise exception 'Archivo de importaciones completo. Revise almacenamiento antes de ampliar el límite.'; end if;
  insert into public.schedule_imports(created_by,storage_path,status,extraction,processor)
    values(auth.uid(),p_storage_path,'review',p_extraction,'tesseract.js-6.0.1/spa/moravia-weekly-v1') returning * into result;
  return result;
end $$;
revoke all on function public.register_schedule_extraction(text,jsonb) from public,anon;
grant execute on function public.register_schedule_extraction(text,jsonb) to authenticated;

create or replace function private.schedule_candidates(p_entry jsonb) returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'entity',q.entity,'title',q.title,'date',q.date,'start_time',q.start_time,'venue_name',q.venue_name)),'[]') from (
    select a.id,'sports_activities'::text as entity,a.title,a.date,a.start_time,coalesce(v.name,x.name) as venue_name
    from public.sports_activities a left join public.venues v on v.id=a.venue_id left join public.external_venues x on x.id=a.external_venue_id
    where a.date=nullif(p_entry->>'date','')::date and a.category_id is not distinct from nullif(p_entry->>'category_id','')::uuid
      and a.type=case p_entry->>'type' when 'TRAINING' then 'training' when 'OTHER' then 'other' else '' end
      and (a.start_time is not distinct from nullif(p_entry->>'start_time','')::time
        or ((a.venue_id is not distinct from nullif(p_entry->>'venue_id','')::uuid and a.external_venue_id is not distinct from nullif(p_entry->>'external_venue_id','')::uuid)
          and (a.start_time is null or nullif(p_entry->>'start_time','') is null or abs(extract(epoch from (a.start_time-nullif(p_entry->>'start_time','')::time)))<=5400)))
    union all
    select m.id,'matches','Corazón Moraviano vs. '||m.opponent_name,(m.match_date at time zone 'America/Costa_Rica')::date,(m.match_date at time zone 'America/Costa_Rica')::time,coalesce(v.name,x.name)
    from public.matches m left join public.venues v on v.id=m.venue_id left join public.external_venues x on x.id=m.external_venue_id
    where p_entry->>'type'='MATCH' and (m.match_date at time zone 'America/Costa_Rica')::date=nullif(p_entry->>'date','')::date
      and m.category_id is not distinct from nullif(p_entry->>'category_id','')::uuid
      and (lower(regexp_replace(m.opponent_name,'[^[:alnum:]]','','g'))=lower(regexp_replace(p_entry->>'opponent_name','[^[:alnum:]]','','g'))
        or (m.match_date at time zone 'America/Costa_Rica')::time=nullif(p_entry->>'start_time','')::time)
  ) q;
$$;
revoke all on function private.schedule_candidates(jsonb) from public,anon,authenticated;
create or replace function public.preview_schedule_import(p_entries jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare item jsonb; result jsonb:='[]'; i integer:=0;
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  if jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries)>100 or pg_column_size(p_entries)>262144 then raise exception 'Máximo 100 actividades / 256 KiB.'; end if;
  for item in select value from jsonb_array_elements(p_entries) loop
    result:=result||jsonb_build_array(jsonb_build_object('index',i,'candidates',case when item->>'action'='skip' then '[]'::jsonb else private.schedule_candidates(item) end)); i:=i+1;
  end loop;
  return result;
end $$;
revoke all on function public.preview_schedule_import(jsonb) from public,anon;
grant execute on function public.preview_schedule_import(jsonb) to authenticated;

create or replace function public.commit_schedule_import(p_import_id uuid,p_entries jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.schedule_imports; item jsonb; candidate jsonb; target_id uuid; saved_id uuid; activity jsonb; details jsonb;
  inserted_count integer:=0; updated_count integer:=0; skipped_count integer:=0; result jsonb; touched_ids uuid[]:='{}';
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  if jsonb_typeof(p_entries)<>'array' or jsonb_array_length(p_entries) not between 1 and 100 or pg_column_size(p_entries)>262144 then raise exception 'Máximo 100 actividades / 256 KiB.'; end if;
  select * into job from public.schedule_imports where id=p_import_id for update;
  if not found or job.status<>'review' then raise exception 'La importación no está lista para revisión o ya fue confirmada.'; end if;
  -- Serialize against both imports and manual writes while duplicates are checked.
  lock table public.matches,public.sports_activities in share row exclusive mode;
  for item in select value from jsonb_array_elements(p_entries) loop
    if item->>'action'='skip' then skipped_count:=skipped_count+1; continue; end if;
    if item->>'action' is null or item->>'action' not in ('insert','update') then raise exception 'Confirme insertar, actualizar o descartar cada fila.'; end if;
    if item->>'type' is null or item->>'type' not in ('TRAINING','MATCH','OTHER') then raise exception 'Resuelva el tipo de cada actividad antes de importar.'; end if;
    if nullif(item->>'category_id','') is null or not exists(select 1 from public.categories where id=(item->>'category_id')::uuid) then raise exception 'Seleccione una categoría existente.'; end if;
    if not coalesce(item->>'date' ~ '^\d{4}-\d{2}-\d{2}$',false) then raise exception 'Seleccione una fecha válida.'; end if;
    if nullif(item->>'call_time','')::time>nullif(item->>'start_time','')::time then raise exception 'La convocatoria no puede ser posterior al inicio.'; end if;
    if nullif(item->>'venue','') is not null and nullif(item->>'venue_id','') is null and nullif(item->>'external_venue_id','') is null then raise exception 'Vincule la sede detectada con una sede existente o externa.'; end if;
    candidate:=private.schedule_candidates(item); target_id:=nullif(item->>'target_id','')::uuid;
    if item->>'action'='insert' and jsonb_array_length(candidate)>0 then raise exception 'Posible duplicado: seleccione conservar/descartar o actualizar el registro existente.'; end if;
    if item->>'action'='update' and (target_id is null or not exists(select 1 from jsonb_array_elements(candidate) c where c->>'id'=target_id::text)) then raise exception 'El registro elegido para actualizar no coincide con la actividad.'; end if;
    if item->>'action'='insert' then target_id:=null; end if;
    if target_id=any(touched_ids) then raise exception 'Dos filas intentan actualizar la misma actividad. Revise la selección.'; end if;
    details:=jsonb_build_object('call_time',nullif(item->>'call_time',''),'coaches',coalesce(item->'coaches','[]'::jsonb),'notes',item->>'notes','uniform',item->>'uniform');
    if item->>'type'='MATCH' then
      if nullif(item->>'start_time','') is null or length(trim(coalesce(item->>'opponent_name','')))<2 then raise exception 'Un partido requiere rival y hora; use Otra actividad para competencias pendientes.'; end if;
      if target_id is null then
        saved_id:=public.save_match_with_venue(jsonb_build_object('category_id',item->>'category_id','venue_id',item->>'venue_id','external_venue_id',item->>'external_venue_id',
          'opponent_name',item->>'opponent_name','competition',item->>'competition','match_date',((item->>'date')::date+((item->>'start_time')::time)) at time zone 'America/Costa_Rica',
          'court',item->>'court','end_time',item->>'end_time','home_or_away',coalesce(item->>'home_or_away','away'),'status','scheduled','is_published',false),null,null);
      else
        if exists(select 1 from public.matches where id=target_id and status in ('live','finished')) then raise exception 'No se puede sustituir mediante importación un partido en curso o finalizado.'; end if;
        update public.matches set category_id=(item->>'category_id')::uuid,venue_id=nullif(item->>'venue_id','')::uuid,external_venue_id=nullif(item->>'external_venue_id','')::uuid,
          opponent_name=item->>'opponent_name',competition=item->>'competition',match_date=((item->>'date')::date+((item->>'start_time')::time)) at time zone 'America/Costa_Rica',
          home_or_away=coalesce(item->>'home_or_away','away'),court=item->>'court',end_time=nullif(item->>'end_time','')::time,status='scheduled',is_published=false where id=target_id;
        saved_id:=target_id;
      end if;
      insert into public.activity_private_details(match_id,call_time,coaches,notes,uniform,source_import_id)
      values(saved_id,nullif(details->>'call_time','')::time,array(select jsonb_array_elements_text(details->'coaches')),details->>'notes',details->>'uniform',p_import_id)
      on conflict(match_id) do update set call_time=excluded.call_time,coaches=excluded.coaches,notes=excluded.notes,uniform=excluded.uniform,source_import_id=excluded.source_import_id;
    else
      activity:=jsonb_build_object('type',case item->>'type' when 'TRAINING' then 'training' else 'other' end,'title',coalesce(nullif(item->>'title',''),item->>'category'),
        'category_id',item->>'category_id','date',item->>'date','start_time',item->>'start_time','end_time',item->>'end_time','venue_id',item->>'venue_id','external_venue_id',item->>'external_venue_id',
        'court',item->>'court','competition',item->>'competition','status','scheduled','is_published',false);
      saved_id:=public.save_sports_activity(activity,details,target_id);
      update public.activity_private_details set source_import_id=p_import_id where activity_id=saved_id;
    end if;
    touched_ids:=array_append(touched_ids,saved_id);
    if target_id is null then inserted_count:=inserted_count+1; else updated_count:=updated_count+1; end if;
  end loop;
  result:=jsonb_build_object('inserted',inserted_count,'updated',updated_count,'skipped',skipped_count);
  update public.schedule_imports set status='committed',summary=result,reviewed_entries=p_entries,committed_at=now() where id=p_import_id;
  return result;
end $$;
revoke all on function public.commit_schedule_import(uuid,jsonb) from public,anon;
grant execute on function public.commit_schedule_import(uuid,jsonb) to authenticated;

commit;
