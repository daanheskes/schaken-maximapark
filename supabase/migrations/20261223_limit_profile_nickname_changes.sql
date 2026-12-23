create table if not exists public.profile_nickname_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  changed_at timestamptz not null default now()
);

create index if not exists profile_nickname_changes_user_changed_at_idx
  on public.profile_nickname_changes (user_id, changed_at desc);

alter table public.profile_nickname_changes enable row level security;
revoke all on table public.profile_nickname_changes from public, anon, authenticated;

create or replace function public.nickname_change_status()
returns table(changes_last_24h integer, next_change_allowed_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
  v_third_newest timestamptz;
begin
  if v_user_id is null then
    changes_last_24h := 0;
    next_change_allowed_at := null;
    return next;
  end if;

  select count(*)
    into v_count
  from public.profile_nickname_changes
  where user_id = v_user_id
    and changed_at > now() - interval '24 hours';

  if v_count >= 3 then
    select changed_at
      into v_third_newest
    from public.profile_nickname_changes
    where user_id = v_user_id
      and changed_at > now() - interval '24 hours'
    order by changed_at desc
    offset 2
    limit 1;
  end if;

  changes_last_24h := v_count;
  next_change_allowed_at := case
    when v_count >= 3 then v_third_newest + interval '24 hours'
    else null
  end;
  return next;
end;
$$;

revoke all on function public.nickname_change_status() from public, anon;
grant execute on function public.nickname_change_status() to authenticated;

create or replace function public.record_profile_nickname_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if tg_op = 'UPDATE'
     and new.nickname is distinct from old.nickname
     and new.nickname <> 'Verwijderd'
  then
    select count(*)
      into v_count
    from public.profile_nickname_changes
    where user_id = new.id
      and changed_at > now() - interval '24 hours';

    if v_count >= 3 then
      raise exception 'Je kunt maximaal 3 keer per 24 uur je naam wijzigen.';
    end if;

    insert into public.profile_nickname_changes (user_id)
    values (new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists record_profile_nickname_change on public.profiles;
create trigger record_profile_nickname_change
  after update of nickname on public.profiles
  for each row execute function public.record_profile_nickname_change();
