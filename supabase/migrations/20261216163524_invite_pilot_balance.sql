-- Auto-credit €1 when a participant joins the pilot through an invite link.
-- Idempotent: one "Pilot welcome balance" ledger entry per user.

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
  current_balance integer;
  next_balance integer;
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

  if not exists (
    select 1
    from public.balance_transactions
    where user_id = auth.uid()
      and kind = 'admin_credit'
      and note = 'Pilot welcome balance'
  ) then
    select balance_cents into current_balance
    from public.profiles
    where id = auth.uid()
    for update;
    if current_balance is null then
      raise exception 'Profile not found';
    end if;
    next_balance := current_balance + 100;
    update public.profiles
    set balance_cents = next_balance
    where id = auth.uid();
    insert into public.balance_transactions (
      user_id, amount_cents, balance_after_cents, kind,
      counterparty_type, counterparty_id, created_by, note
    ) values (
      auth.uid(), 100, next_balance, 'admin_credit',
      'admin', null, null, 'Pilot welcome balance'
    );
  end if;

  return gid;
end $$;

revoke all on function public.join_group(text) from public, anon;
grant execute on function public.join_group(text) to authenticated;

-- Backfill existing invite members who never received the pilot welcome credit.
do $$
declare
  member record;
  current_balance integer;
  next_balance integer;
begin
  for member in
    select distinct m.user_id
    from public.group_memberships m
    where m.role = 'member'
      and not exists (
        select 1
        from public.balance_transactions bt
        where bt.user_id = m.user_id
          and bt.kind = 'admin_credit'
          and bt.note = 'Pilot welcome balance'
      )
  loop
    select balance_cents into current_balance
    from public.profiles
    where id = member.user_id
    for update;
    if current_balance is null then
      continue;
    end if;
    next_balance := current_balance + 100;
    update public.profiles
    set balance_cents = next_balance
    where id = member.user_id;
    insert into public.balance_transactions (
      user_id, amount_cents, balance_after_cents, kind,
      counterparty_type, counterparty_id, created_by, note
    ) values (
      member.user_id, 100, next_balance, 'admin_credit',
      'admin', null, null, 'Pilot welcome balance'
    );
  end loop;
end $$;
