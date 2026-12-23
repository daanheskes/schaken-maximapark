update public.profiles
set nickname = left(nickname, 16)
where char_length(nickname) > 16;

alter table public.profiles drop constraint if exists profiles_nickname_length_check;
alter table public.profiles add constraint profiles_nickname_length_check check (char_length(nickname) <= 16);
