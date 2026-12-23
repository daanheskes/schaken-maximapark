alter table public.registrations
  add column if not exists has_clock boolean not null default false;
