-- Run once in the Supabase SQL editor on a new project, before creating app users.
-- Product tables belong in supabase/migrations after this file has been applied.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  email text not null unique,
  is_admin boolean not null default false,
  balance_cents integer not null default 0 check (balance_cents >= 0),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy own_profile on public.profiles
  for select to authenticated
  using (id = auth.uid());

grant select on public.profiles to authenticated;

create function public.handle_signup() returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    left(
      coalesce(
        nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
        split_part(new.email, '@', 1)
      ),
      100
    ),
    lower(new.email)
  );
  return new;
end $$;

create trigger user_signup
  after insert on auth.users
  for each row execute function public.handle_signup();

revoke all on function public.handle_signup() from public, anon, authenticated;

create function public.update_profile_name(full_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to update your name';
  end if;
  if full_name is null or length(trim(full_name)) not between 1 and 100 then
    raise exception 'Enter a full name between 1 and 100 characters';
  end if;
  update public.profiles set name = trim(full_name) where id = auth.uid();
  if not found then
    raise exception 'Your profile could not be found';
  end if;
end $$;

revoke all on function public.update_profile_name(text) from public, anon;
grant execute on function public.update_profile_name(text) to authenticated;
