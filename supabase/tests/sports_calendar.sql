-- Execute against a disposable local database with migrations applied. Always rolls back.
begin;
insert into auth.users(id,email) values('22222222-2222-4222-8222-222222222222','admin@example.test') on conflict(id) do nothing;
insert into public.admin_users(user_id) values('22222222-2222-4222-8222-222222222222') on conflict do nothing;
insert into public.categories(id,name,slug,is_active) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','QA Calendar','qa-calendar',true);
insert into public.venues(id,name) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','QA home');
insert into storage.objects(bucket_id,name) values('schedule-sources','22222222-2222-4222-8222-222222222222/12345678-1234-4234-8234-123456789abc.jpg');
insert into public.schedule_imports(id,created_by,storage_path,status,extraction) values
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','qa-source.png','review','{"entries":[]}'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab','22222222-2222-4222-8222-222222222222','qa-source2.png','review','{"entries":[]}'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac','22222222-2222-4222-8222-222222222222','qa-source3.png','review','{"entries":[]}');
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
set local role authenticated;
do $$ declare match_id uuid; away_id uuid; total integer; response jsonb; entry jsonb; target uuid; bad jsonb; extraction_job public.schedule_imports; begin
  extraction_job:=public.register_schedule_extraction('22222222-2222-4222-8222-222222222222/12345678-1234-4234-8234-123456789abc.jpg','{"entries":[{"type":"NEEDS_REVIEW"}],"ocr":{"template":"moravia-weekly-v1"}}');
  if extraction_job.status<>'review' or extraction_job.processor not like 'tesseract%' then raise exception 'ASSERT: local OCR metadata missing'; end if;
  if (public.register_schedule_extraction(extraction_job.storage_path,extraction_job.extraction)).id<>extraction_job.id then raise exception 'ASSERT: source registration not idempotent'; end if;
  begin
    perform public.register_schedule_extraction('11111111-1111-4111-8111-111111111111/foreign.jpg','{"entries":[{}]}');
    raise exception 'ASSERT: foreign source accepted';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  begin
    perform public.register_schedule_extraction(extraction_job.storage_path,'{"entries":[]}');
    raise exception 'ASSERT: empty extraction accepted';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  match_id:=public.save_match_with_venue('{"opponent_name":"QA Rival","match_date":"2026-10-03T09:00:00-06:00","venue_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","home_or_away":"home"}');
  if not exists(select 1 from public.matches where id=match_id and match_date='2026-10-03T15:00:00Z'::timestamptz) then raise exception 'ASSERT: CR timezone mismatch'; end if;
  away_id:=public.save_match_with_venue('{"opponent_name":"QA Away","match_date":"2026-10-04T10:00:00-06:00","home_or_away":"away"}',null,'{"name":"QA External","address":"Pococí","google_maps_url":"https://maps.google.com/"}');
  if not exists(select 1 from public.matches where id=away_id and external_venue_id is not null and venue_id is null) then raise exception 'ASSERT: external venue missing'; end if;
  select count(*) into total from public.external_venues;
  begin
    perform public.save_match_with_venue('{"opponent_name":"QA Invalid","match_date":"2026-10-04T10:00:00-06:00","home_or_away":"away","status":"finished","our_score":3,"opponent_score":3}',null,'{"name":"QA Must Roll Back"}');
    raise exception 'ASSERT: accepted contradictory result';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  if (select count(*) from public.external_venues)<>total then raise exception 'ASSERT: orphan external venue'; end if;
  begin
    update public.matches set status='scheduled',our_score=1,opponent_score=0 where id=match_id;
    raise exception 'ASSERT: accepted scheduled score';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  update public.matches set status='finished',our_score=3,opponent_score=0,set_scores='[{"ours":25,"theirs":20},{"ours":25,"theirs":21},{"ours":26,"theirs":24}]' where id=match_id;
  begin
    update public.matches set set_scores='[{"ours":25},{"ours":25,"theirs":21},{"ours":26,"theirs":24}]' where id=match_id;
    raise exception 'ASSERT: accepted missing set points';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  entry:='{"type":"TRAINING","category_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","category":"QA Calendar","date":"2026-09-29","call_time":"17:15","start_time":"17:20","end_time":"18:50","venue_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","venue":"QA home","title":"QA Training","coaches":["Private coach"],"notes":"PRIVATE","uniform":"PRIVATE","action":"insert"}';
  perform public.save_schedule_import_draft(extraction_job.id,jsonb_build_array(entry));
  if not exists(select 1 from public.schedule_imports where id=extraction_job.id and reviewed_entries=jsonb_build_array(entry)) then raise exception 'ASSERT: import draft was not saved'; end if;
  perform public.clear_schedule_import_draft(extraction_job.id);
  if exists(select 1 from public.schedule_imports where id=extraction_job.id and reviewed_entries is not null) then raise exception 'ASSERT: import draft was not cleared'; end if;
  response:=public.commit_schedule_import('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_array(entry));
  if response->>'inserted'<>'1' then raise exception 'ASSERT: incorrect import summary'; end if;
  select id into target from public.sports_activities where title='QA Training';
  if not exists(select 1 from public.activity_private_details where activity_id=target and call_time='17:15' and notes='PRIVATE' and source_import_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') then raise exception 'ASSERT: source/private details missing'; end if;
  if exists(select 1 from public.sports_calendar where id=target) then raise exception 'ASSERT: public view shows admin draft'; end if;
  response:=public.preview_schedule_import(jsonb_build_array(entry||'{"start_time":"17:30"}'));
  if jsonb_array_length(response->0->'candidates')<>1 then raise exception 'ASSERT: corrected time evades duplicate check'; end if;
  begin
    perform public.commit_schedule_import('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab',jsonb_build_array(entry));
    raise exception 'ASSERT: duplicate accepted';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  if (select status from public.schedule_imports where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab')<>'review' then raise exception 'ASSERT: failed import changes job'; end if;
  response:=public.commit_schedule_import('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab',jsonb_build_array(entry||jsonb_build_object('action','update','target_id',target,'start_time','17:30')));
  if response->>'updated'<>'1' or not exists(select 1 from public.sports_activities where id=target and start_time='17:30') then raise exception 'ASSERT: update missing'; end if;
  bad:=entry||'{"date":"2026-10-02","end_time":"16:00"}';
  select count(*) into total from public.sports_activities;
  begin
    perform public.commit_schedule_import('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac',jsonb_build_array(entry||'{"date":"2026-10-01"}',bad));
    raise exception 'ASSERT: invalid batch accepted';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  if (select count(*) from public.sports_activities)<>total then raise exception 'ASSERT: partial import persisted'; end if;
  update public.sports_activities set is_published=true where id=target;
  update public.matches set is_published=true where id=away_id;
  insert into public.social_posts(platform,post_url) values('Instagram','https://www.instagram.com/reel/QA_shortCode/?utm_source=test');
  if not exists(select 1 from public.social_posts where external_id='QA_shortCode') then raise exception 'ASSERT: shortcode missing'; end if;
  begin
    insert into public.social_posts(platform,post_url) values('Instagram','https://instagram.com.evil.test/p/QA/');
    raise exception 'ASSERT: invalid Instagram URL accepted';
  exception when others then if sqlerrm like 'ASSERT:%' then raise; end if; end;
  delete from public.matches where id=match_id;
  if exists(select 1 from public.matches where id=match_id) then raise exception 'ASSERT: delete failed'; end if;
end $$;
reset role;
-- Retention clock gates execution to one purge per full 14 days.
insert into public.matches(id,opponent_name,match_date) values
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1','QA expired','now'::timestamptz-interval '16 days'),
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd2','QA upcoming','now'::timestamptz+interval '16 days');
insert into public.events(id,title,slug,start_date,is_published) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','QA expired event','qa-expired-retention','now'::timestamptz-interval '16 days',true),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','QA upcoming event','qa-upcoming-retention','now'::timestamptz+interval '16 days',true);
insert into public.sports_activities(id,type,title,category_id,date,start_time,is_published) values
  ('ffffffff-ffff-4fff-8fff-fffffffffff1','training','QA expired training','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',(now() at time zone 'America/Costa_Rica')::date-16,'09:00',false),
  ('ffffffff-ffff-4fff-8fff-fffffffffff2','training','QA upcoming training','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',(now() at time zone 'America/Costa_Rica')::date+16,'09:00',false);
do $$ begin
  perform public.prune_old_matches();
  if not exists(select 1 from public.matches where id='dddddddd-dddd-4ddd-8ddd-ddddddddddd1') then raise exception 'ASSERT: ran before 14 days'; end if;
end $$;
update private.sports_retention_clock set last_run_at=now()-interval '15 days' where singleton;
select public.prune_old_matches();
do $$ begin
  if exists(select 1 from public.matches where id='dddddddd-dddd-4ddd-8ddd-ddddddddddd1') then raise exception 'ASSERT: expired match retained'; end if;
  if exists(select 1 from public.events where id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1') then raise exception 'ASSERT: expired event retained'; end if;
  if exists(select 1 from public.sports_activities where id='ffffffff-ffff-4fff-8fff-fffffffffff1') then raise exception 'ASSERT: expired activity retained'; end if;
  if not exists(select 1 from public.matches where id='dddddddd-dddd-4ddd-8ddd-ddddddddddd2') then raise exception 'ASSERT: upcoming match deleted'; end if;
  if not exists(select 1 from public.events where id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2') then raise exception 'ASSERT: upcoming event deleted'; end if;
  if not exists(select 1 from public.sports_activities where id='ffffffff-ffff-4fff-8fff-fffffffffff2') then raise exception 'ASSERT: upcoming activity deleted'; end if;
end $$;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set local role authenticated;
do $$ begin
  if exists(select 1 from public.activity_private_details) then raise exception 'ASSERT: member sees private details'; end if;
  if exists(select 1 from public.schedule_imports) then raise exception 'ASSERT: member sees source extraction'; end if;
  begin
    perform public.register_schedule_extraction('foreign.jpg','{"entries":[{}]}');
    raise exception 'ASSERT: member registered OCR';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_sports_activity('{}','{}');
    raise exception 'ASSERT: member saved activity';
  exception when insufficient_privilege then null; end;
  begin
    perform public.commit_schedule_import('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','[]');
    raise exception 'ASSERT: member committed import';
  exception when insufficient_privilege then null; end;
  begin
    perform public.save_schedule_import_draft('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab','[]');
    raise exception 'ASSERT: member saved import draft';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  if not exists(select 1 from public.sports_calendar where title='QA Training' and start_time='17:30') then raise exception 'ASSERT: public activity missing'; end if;
  if not exists(select 1 from public.sports_calendar where opponent_name='QA Away' and venue_name='QA External') then raise exception 'ASSERT: external venue hidden'; end if;
  begin
    perform 1 from public.activity_private_details;
    raise exception 'ASSERT: anon reads private details';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.schedule_imports;
    raise exception 'ASSERT: anon reads source extraction';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set constraints all immediate;
rollback;
select 'PASS: timezone, CRUD, result validation, atomic rollback, duplicate review, private RLS, public projection, Instagram validation' as result;
