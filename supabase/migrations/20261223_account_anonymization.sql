create table if not exists public.deleted_account_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

alter table public.deleted_account_emails enable row level security;
revoke all on table public.deleted_account_emails from public, anon, authenticated;

create or replace function public.restore_deleted_account_email()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
begin
  select d.email into v_email
  from public.deleted_account_emails d
  where d.user_id = new.id;

  if v_email is null then
    return new;
  end if;

  if (
    (new.email like 'deleted-%@deleted.invalid'
     and new.last_sign_in_at is not distinct from old.last_sign_in_at)
    or (
      new.email not like 'deleted-%@deleted.invalid'
      and new.email is not distinct from old.email
      and new.last_sign_in_at is not distinct from old.last_sign_in_at
    )
  ) then
    return new;
  end if;

  delete from public.deleted_account_emails where user_id = new.id;

  update auth.users
  set email = v_email
  where id = new.id and email <> v_email;

  update auth.identities
  set identity_data = jsonb_set(
    coalesce(identity_data, '{}'::jsonb),
    '{email}',
    to_jsonb(v_email),
    true
  )
  where user_id = new.id;

  return new;
end;
$$;

drop trigger if exists restore_deleted_account_email_trigger on auth.users;
create trigger restore_deleted_account_email_trigger
  after update of email, last_sign_in_at on auth.users
  for each row execute function public.restore_deleted_account_email();

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_anonymous_email text;
begin
  if auth.uid() is null then
    raise exception 'Niet aangemeld';
  end if;

  select u.email into v_email
  from auth.users u
  where u.id = auth.uid();

  v_anonymous_email := 'deleted-' || replace(auth.uid()::text, '-', '') || '@deleted.invalid';

  if v_email is not null and v_email <> v_anonymous_email then
    insert into public.deleted_account_emails(user_id, email)
    values (auth.uid(), v_email)
    on conflict (user_id) do update set email = excluded.email;
  end if;

  update public.profiles
  set nickname = 'Verwijderd',
      rating = 'Beginner',
      updated_at = now()
  where id = auth.uid();

  insert into public.profiles (id, nickname, rating)
  values (auth.uid(), 'Verwijderd', 'Beginner')
  on conflict (id) do update
  set nickname = 'Verwijderd',
      rating = 'Beginner',
      updated_at = now();

  update auth.users
  set email = v_anonymous_email,
      raw_user_meta_data = '{}'::jsonb
  where id = auth.uid();

  update auth.identities
  set identity_data = coalesce(identity_data, '{}'::jsonb)
    - 'email' - 'name' - 'given_name' - 'family_name' - 'picture'
    - 'avatar_url' - 'full_name'
  where user_id = auth.uid();

  delete from public.registrations where user_id = auth.uid();
  update public.event_chat_messages
  set message = 'Een gebruiker heeft zich uitgeschreven.'
  where user_id = auth.uid() and kind = 'withdrawal';
end;
$$;

revoke all on function public.delete_own_account() from public;
revoke all on function public.delete_own_account() from anon;
grant execute on function public.delete_own_account() to authenticated;
