begin;

-- Review jobs have no published records. Return the private source path so the
-- client can remove the Storage object through the supported Storage API.
create or replace function public.delete_schedule_import_draft(p_import_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare source_path text;
begin
  if not private.is_admin() then raise exception 'Solo administradores.' using errcode='42501'; end if;
  select storage_path into source_path from public.schedule_imports
    where id=p_import_id and status='review' for update;
  if source_path is null then raise exception 'El borrador no existe o ya fue importado.'; end if;
  delete from public.schedule_imports where id=p_import_id and status='review';
  return source_path;
end $$;

revoke all on function public.delete_schedule_import_draft(uuid) from public,anon;
grant execute on function public.delete_schedule_import_draft(uuid) to authenticated;

commit;
