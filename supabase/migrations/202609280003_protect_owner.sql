-- Preserve the original administrator while allowing delegated admins.
begin;

alter table public.admin_users add column is_owner boolean not null default false;
update public.admin_users set is_owner = true
where user_id = (select user_id from public.admin_users order by created_at, user_id limit 1);

create or replace function public.revoke_admin_access(target_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only an administrator can revoke access' using errcode = '42501'; end if;
  if target_user_id = auth.uid() then raise exception 'You cannot revoke your own access'; end if;
  if exists (select 1 from public.admin_users where user_id = target_user_id and is_owner) then
    raise exception 'La cuenta principal no puede perder acceso desde este panel.';
  end if;
  if not exists (select 1 from public.admin_users where user_id = target_user_id) then raise exception 'Account is not an administrator'; end if;
  delete from public.admin_users where user_id = target_user_id;
  update public.admin_requests set approved_at = null, requested_at = now() where user_id = target_user_id;
end;
$$;
revoke all on function public.revoke_admin_access(uuid) from public, anon, authenticated;
grant execute on function public.revoke_admin_access(uuid) to authenticated;

commit;
