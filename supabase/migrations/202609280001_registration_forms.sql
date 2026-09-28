-- Apply after 202609270001_staff_and_match_retention.sql.
begin;

create table public.registration_forms (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 2 and 160),
  form_url text not null check (form_url ~ '^https://[^[:space:]]+$' and length(form_url) <= 2000),
  category_id uuid references public.categories(id) on delete set null,
  description text check (description is null or length(description) <= 1000),
  opens_at timestamptz,
  closes_at timestamptz,
  display_order integer not null default 0 check (display_order >= 0),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint registration_forms_valid_window check (opens_at is null or closes_at is null or closes_at > opens_at)
);

create index idx_registration_forms_visible on public.registration_forms(display_order) where is_active;
create trigger set_updated_at before update on public.registration_forms
  for each row execute function public.set_updated_at();

alter table public.registration_forms enable row level security;
revoke all on public.registration_forms from public, anon, authenticated;
grant select on public.registration_forms to anon, authenticated;
grant insert, update, delete on public.registration_forms to authenticated;
create policy registration_forms_public_read on public.registration_forms for select to anon, authenticated
  using (is_active and (opens_at is null or opens_at <= now()) and (closes_at is null or closes_at > now()));
create policy registration_forms_admin_select on public.registration_forms for select to authenticated using ((select private.is_admin()));
create policy registration_forms_admin_insert on public.registration_forms for insert to authenticated with check ((select private.is_admin()));
create policy registration_forms_admin_update on public.registration_forms for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy registration_forms_admin_delete on public.registration_forms for delete to authenticated using ((select private.is_admin()));

commit;
