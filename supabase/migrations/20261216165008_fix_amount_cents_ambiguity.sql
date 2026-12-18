-- Qualify amount_cents so the function parameter does not collide with
-- contribution_allocations.amount_cents / balance_transactions.amount_cents.

create or replace function public.contribute_to_round(
  rid uuid,
  amount_cents integer
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  round public.giving_rounds%rowtype;
  grp public.giving_groups%rowtype;
  used integer;
  allocation_id uuid;
  current_balance integer;
  next_balance integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to contribute from your balance';
  end if;
  if contribute_to_round.amount_cents is distinct from 100 then
    raise exception 'Pilot contributions are fixed at €1';
  end if;
  select * into round from public.giving_rounds where id = rid for update;
  if round.id is null then
    raise exception 'Giving round not found';
  end if;
  if round.status <> 'open' then
    raise exception 'You can only contribute while voting is open';
  end if;
  select * into grp from public.giving_groups where id = round.group_id;
  if not exists(
    select 1 from public.group_memberships
    where group_id = round.group_id and user_id = auth.uid() and status = 'approved'
  ) then
    raise exception 'You must be a member of this group';
  end if;
  select p.balance_cents into current_balance
  from public.profiles p where p.id = auth.uid() for update;
  if current_balance < contribute_to_round.amount_cents then
    raise exception 'Insufficient balance (% cents available)', current_balance;
  end if;
  select coalesce(sum(a.amount_cents), 0)::int into used
  from public.contribution_allocations a where a.group_id = grp.id;
  if used + contribute_to_round.amount_cents > grp.funding_limit_cents then
    raise exception 'This contribution would exceed the group funding limit';
  end if;
  next_balance := current_balance - contribute_to_round.amount_cents;
  update public.profiles
  set balance_cents = next_balance
  where id = auth.uid();
  insert into public.contribution_allocations (
    round_id, group_id, user_id, amount_cents, allocated_by
  ) values (
    rid, round.group_id, auth.uid(), contribute_to_round.amount_cents, auth.uid()
  )
  on conflict (round_id, user_id) do nothing
  returning id into allocation_id;
  if allocation_id is null then
    update public.profiles
    set balance_cents = current_balance
    where id = auth.uid();
    raise exception 'You already contributed to this round';
  end if;
  insert into public.balance_transactions (
    user_id, amount_cents, balance_after_cents, kind,
    counterparty_type, counterparty_id, round_id, created_by, note
  ) values (
    auth.uid(), -contribute_to_round.amount_cents, next_balance, 'round_allocation',
    'group', round.group_id::text, rid, auth.uid(),
    'Contributed to giving round'
  );
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object(
      'memberId', auth.uid(),
      'amountCents', contribute_to_round.amount_cents
    ));
  return allocation_id;
end $$;

revoke all on function public.contribute_to_round(uuid, integer) from public, anon;
grant execute on function public.contribute_to_round(uuid, integer) to authenticated;

create or replace function public.admin_allocate_contribution(
  rid uuid,
  member_id uuid,
  amount_cents integer default 100
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  round public.giving_rounds%rowtype;
  grp public.giving_groups%rowtype;
  used integer;
  allocation_id uuid;
  current_balance integer;
  next_balance integer;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can allocate into a round';
  end if;
  if admin_allocate_contribution.amount_cents is distinct from 100 then
    raise exception 'Pilot contributions are fixed at €1';
  end if;
  select * into round from public.giving_rounds where id = rid for update;
  if round.id is null then
    raise exception 'Giving round not found';
  end if;
  if round.status <> 'open' then
    raise exception 'Allocations can only be added while the round is open';
  end if;
  select * into grp from public.giving_groups where id = round.group_id;
  if not exists(
    select 1 from public.group_memberships
    where group_id = round.group_id and user_id = member_id and status = 'approved'
  ) then
    raise exception 'Participant must be a member of this group';
  end if;
  select p.balance_cents into current_balance
  from public.profiles p where p.id = member_id for update;
  if current_balance is null then
    raise exception 'User not found';
  end if;
  if current_balance < admin_allocate_contribution.amount_cents then
    raise exception 'Insufficient balance (% cents available)', current_balance;
  end if;
  select coalesce(sum(a.amount_cents), 0)::int into used
  from public.contribution_allocations a where a.group_id = grp.id;
  if used + admin_allocate_contribution.amount_cents > grp.funding_limit_cents then
    raise exception 'This allocation would exceed the group funding limit';
  end if;
  next_balance := current_balance - admin_allocate_contribution.amount_cents;
  update public.profiles
  set balance_cents = next_balance
  where id = member_id;
  insert into public.contribution_allocations (
    round_id, group_id, user_id, amount_cents, allocated_by
  ) values (
    rid, round.group_id, member_id, admin_allocate_contribution.amount_cents, auth.uid()
  )
  on conflict (round_id, user_id) do nothing
  returning id into allocation_id;
  if allocation_id is null then
    update public.profiles
    set balance_cents = current_balance
    where id = member_id;
    raise exception 'This participant already has an allocation for this round';
  end if;
  insert into public.balance_transactions (
    user_id, amount_cents, balance_after_cents, kind,
    counterparty_type, counterparty_id, round_id, created_by, note
  ) values (
    member_id, -admin_allocate_contribution.amount_cents, next_balance, 'round_allocation',
    'group', round.group_id::text, rid, auth.uid(),
    'Allocated into giving round'
  );
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object(
      'memberId', member_id,
      'amountCents', admin_allocate_contribution.amount_cents
    ));
  return allocation_id;
end $$;

revoke all on function public.admin_allocate_contribution(uuid, uuid, integer)
  from public, anon;
grant execute on function public.admin_allocate_contribution(uuid, uuid, integer)
  to authenticated;
