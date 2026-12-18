-- Fix ambiguous invite_token references in invite_preview / join_group.
-- Parameter name collided with giving_groups.invite_token.

create or replace function public.invite_preview(invite_token text)
returns table (
  group_id uuid,
  group_name text,
  description text,
  organiser_name text,
  member_limit integer,
  member_count integer,
  spots_left integer
)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.track_engagement('invite_opened', null, null,
    jsonb_build_object('token', invite_preview.invite_token));
  return query
  select
    g.id,
    g.name,
    g.description,
    p.name,
    g.member_limit,
    (select count(*)::int from public.group_memberships m
      where m.group_id = g.id and m.status in ('pending', 'approved')),
    greatest(
      0,
      g.member_limit - (
        select count(*)::int from public.group_memberships m
        where m.group_id = g.id and m.status in ('pending', 'approved')
      )
    )
  from public.giving_groups g
  join public.profiles p on p.id = g.organiser_id
  where g.invite_token = invite_preview.invite_token;
end $$;

revoke all on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated;

create or replace function public.join_group(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  gid uuid;
  limit_count integer;
  current_count integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to join this group';
  end if;
  select g.id, g.member_limit into gid, limit_count
  from public.giving_groups g
  where g.invite_token = join_group.invite_token;
  if gid is null then
    raise exception 'This invitation link is invalid';
  end if;
  select count(*)::int into current_count
  from public.group_memberships
  where group_id = gid and status in ('pending', 'approved');
  if current_count >= limit_count
    and not exists(
      select 1 from public.group_memberships
      where group_id = gid and user_id = auth.uid()
    )
  then
    raise exception 'This group is full. Ask the organiser for another invitation later.';
  end if;
  insert into public.group_memberships (group_id, user_id, role, status)
  values (gid, auth.uid(), 'member', 'pending')
  on conflict (group_id, user_id) do nothing;
  perform public.track_engagement('group_join', gid, null, '{}'::jsonb);
  return gid;
end $$;

revoke all on function public.join_group(text) from public, anon;
grant execute on function public.join_group(text) to authenticated;
