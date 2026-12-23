alter table public.registrations
  add column if not exists attended boolean not null default false;

drop policy if exists "Admins can update registrations" on public.registrations;
create policy "Admins can update registrations"
  on public.registrations for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can remove registrations" on public.registrations;
create policy "Admins can remove registrations"
  on public.registrations for delete
  using (public.is_admin());
