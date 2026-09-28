-- Self-registration creates a request. Only an existing admin can grant access.
begin;

create table public.admin_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null check (length(trim(email)) between 3 and 320),
  requested_at timestamptz not null default now(),
  approved_at timestamptz
);
create index admin_requests_pending on public.admin_requests(requested_at) where approved_at is null;

-- Keep the existing administrator visible in the new management screen.
insert into public.admin_requests(user_id, email, requested_at, approved_at)
select a.user_id, u.email, a.created_at, a.created_at
from public.admin_users a join auth.users u on u.id = a.user_id
where u.email is not null;

alter table public.admin_requests enable row level security;
revoke all on public.admin_requests from public, anon, authenticated;
grant select, insert on public.admin_requests to authenticated;
create policy admin_requests_read_own on public.admin_requests for select to authenticated
  using (user_id = (select auth.uid()));
create policy admin_requests_read_admin on public.admin_requests for select to authenticated
  using ((select private.is_admin()));
create policy admin_requests_insert_own on public.admin_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and email = (select auth.jwt() ->> 'email') and approved_at is null);

create or replace function public.approve_admin_request(target_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only an administrator can approve accounts' using errcode = '42501'; end if;
  if target_user_id = auth.uid() then raise exception 'You cannot approve yourself'; end if;
  if not exists (
    select 1 from public.admin_requests r join auth.users u on u.id = r.user_id
    where r.user_id = target_user_id and r.approved_at is null and u.email_confirmed_at is not null
  ) then raise exception 'Request missing, already approved, or email unconfirmed'; end if;
  insert into public.admin_users(user_id) values (target_user_id) on conflict do nothing;
  update public.admin_requests set approved_at = now() where user_id = target_user_id;
end;
$$;
revoke all on function public.approve_admin_request(uuid) from public, anon, authenticated;
grant execute on function public.approve_admin_request(uuid) to authenticated;

create or replace function public.revoke_admin_access(target_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Only an administrator can revoke access' using errcode = '42501'; end if;
  if target_user_id = auth.uid() then raise exception 'You cannot revoke your own access'; end if;
  if not exists (select 1 from public.admin_users where user_id = target_user_id) then raise exception 'Account is not an administrator'; end if;
  delete from public.admin_users where user_id = target_user_id;
  update public.admin_requests set approved_at = null, requested_at = now() where user_id = target_user_id;
end;
$$;
revoke all on function public.revoke_admin_access(uuid) from public, anon, authenticated;
grant execute on function public.revoke_admin_access(uuid) to authenticated;

commit;
