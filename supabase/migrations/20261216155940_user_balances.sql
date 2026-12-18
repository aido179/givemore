-- User balances: available credit to share across groups/causes.
-- POC has no payments — only the platform admin can credit or set balances.
-- Allocating into a giving round debits the member's balance.

alter table public.profiles
  add column if not exists balance_cents integer not null default 0
    check (balance_cents >= 0);

create table if not exists public.balance_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  amount_cents integer not null check (amount_cents <> 0),
  balance_after_cents integer not null check (balance_after_cents >= 0),
  kind text not null
    check (kind in ('admin_credit', 'admin_set', 'round_allocation')),
  round_id uuid references public.giving_rounds on delete set null,
  created_by uuid references public.profiles on delete set null,
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists balance_transactions_user_created
  on public.balance_transactions (user_id, created_at desc);

alter table public.balance_transactions enable row level security;

drop policy if exists own_balance_transactions on public.balance_transactions;
create policy own_balance_transactions on public.balance_transactions
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

grant select on public.balance_transactions to authenticated;

create or replace function public.my_balance()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare cents integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in to view your balance';
  end if;
  select balance_cents into cents from public.profiles where id = auth.uid();
  return coalesce(cents, 0);
end $$;

revoke all on function public.my_balance() from public, anon;
grant execute on function public.my_balance() to authenticated;

create or replace function public.admin_set_user_balance(
  member_id uuid,
  new_balance_cents integer,
  note text default ''
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  current_balance integer;
  delta integer;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can update balances';
  end if;
  if new_balance_cents is null or new_balance_cents < 0 then
    raise exception 'Balance cannot be negative';
  end if;
  select balance_cents into current_balance
  from public.profiles where id = member_id for update;
  if current_balance is null then
    raise exception 'User not found';
  end if;
  delta := new_balance_cents - current_balance;
  update public.profiles
  set balance_cents = new_balance_cents
  where id = member_id;
  if delta <> 0 then
    insert into public.balance_transactions (
      user_id, amount_cents, balance_after_cents, kind, created_by, note
    ) values (
      member_id, delta, new_balance_cents, 'admin_set', auth.uid(),
      coalesce(nullif(trim(note), ''), 'Admin set balance')
    );
  end if;
  return new_balance_cents;
end $$;

revoke all on function public.admin_set_user_balance(uuid, integer, text)
from public, anon;
grant execute on function public.admin_set_user_balance(uuid, integer, text)
to authenticated;

create or replace function public.admin_credit_user_balance(
  member_id uuid,
  amount_cents integer,
  note text default ''
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  current_balance integer;
  next_balance integer;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can update balances';
  end if;
  if amount_cents is null or amount_cents <= 0 then
    raise exception 'Credit amount must be greater than zero';
  end if;
  select balance_cents into current_balance
  from public.profiles where id = member_id for update;
  if current_balance is null then
    raise exception 'User not found';
  end if;
  next_balance := current_balance + amount_cents;
  update public.profiles
  set balance_cents = next_balance
  where id = member_id;
  insert into public.balance_transactions (
    user_id, amount_cents, balance_after_cents, kind, created_by, note
  ) values (
    member_id, amount_cents, next_balance, 'admin_credit', auth.uid(),
    coalesce(nullif(trim(note), ''), 'Admin credited balance')
  );
  return next_balance;
end $$;

revoke all on function public.admin_credit_user_balance(uuid, integer, text)
from public, anon;
grant execute on function public.admin_credit_user_balance(uuid, integer, text)
to authenticated;

create or replace function public.admin_lookup_user_by_email(user_email text)
returns table (
  user_id uuid,
  name text,
  email text,
  balance_cents integer,
  is_admin boolean
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can look up users';
  end if;
  return query
  select p.id, p.name, p.email, p.balance_cents, p.is_admin
  from public.profiles p
  where p.email = lower(trim(user_email));
end $$;

revoke all on function public.admin_lookup_user_by_email(text) from public, anon;
grant execute on function public.admin_lookup_user_by_email(text) to authenticated;

-- Allocate into a round: debits the member's available balance.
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
  if amount_cents is null or amount_cents <= 0 then
    raise exception 'Allocation must be greater than zero';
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
    raise exception 'Approve the participant before allocating from their balance';
  end if;
  select balance_cents into current_balance
  from public.profiles where id = member_id for update;
  if current_balance is null then
    raise exception 'User not found';
  end if;
  if current_balance < amount_cents then
    raise exception 'Insufficient balance (% cents available)', current_balance;
  end if;
  select coalesce(sum(amount_cents), 0)::int into used
  from public.contribution_allocations where group_id = grp.id;
  if used + amount_cents > grp.funding_limit_cents then
    raise exception 'This allocation would exceed the group funding limit';
  end if;
  next_balance := current_balance - amount_cents;
  update public.profiles
  set balance_cents = next_balance
  where id = member_id;
  insert into public.contribution_allocations (
    round_id, group_id, user_id, amount_cents, allocated_by
  ) values (rid, round.group_id, member_id, amount_cents, auth.uid())
  on conflict (round_id, user_id) do nothing
  returning id into allocation_id;
  if allocation_id is null then
    -- restore balance if allocation already existed
    update public.profiles
    set balance_cents = current_balance
    where id = member_id;
    raise exception 'This participant already has an allocation for this round';
  end if;
  insert into public.balance_transactions (
    user_id, amount_cents, balance_after_cents, kind, round_id, created_by, note
  ) values (
    member_id, -amount_cents, next_balance, 'round_allocation', rid, auth.uid(),
    'Allocated into giving round'
  );
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object('memberId', member_id, 'amountCents', amount_cents));
  return allocation_id;
end $$;

-- Members can move their own available balance into an open round.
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
  if amount_cents is null or amount_cents <= 0 then
    raise exception 'Contribution must be greater than zero';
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
    raise exception 'You must be an approved member of this group';
  end if;
  select balance_cents into current_balance
  from public.profiles where id = auth.uid() for update;
  if current_balance < amount_cents then
    raise exception 'Insufficient balance (% cents available)', current_balance;
  end if;
  select coalesce(sum(amount_cents), 0)::int into used
  from public.contribution_allocations where group_id = grp.id;
  if used + amount_cents > grp.funding_limit_cents then
    raise exception 'This contribution would exceed the group funding limit';
  end if;
  next_balance := current_balance - amount_cents;
  update public.profiles
  set balance_cents = next_balance
  where id = auth.uid();
  insert into public.contribution_allocations (
    round_id, group_id, user_id, amount_cents, allocated_by
  ) values (rid, round.group_id, auth.uid(), amount_cents, auth.uid())
  on conflict (round_id, user_id) do nothing
  returning id into allocation_id;
  if allocation_id is null then
    update public.profiles
    set balance_cents = current_balance
    where id = auth.uid();
    raise exception 'You already contributed to this round';
  end if;
  insert into public.balance_transactions (
    user_id, amount_cents, balance_after_cents, kind, round_id, created_by, note
  ) values (
    auth.uid(), -amount_cents, next_balance, 'round_allocation', rid, auth.uid(),
    'Contributed to giving round'
  );
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object('memberId', auth.uid(), 'amountCents', amount_cents));
  return allocation_id;
end $$;

revoke all on function public.contribute_to_round(uuid, integer) from public, anon;
grant execute on function public.contribute_to_round(uuid, integer) to authenticated;

create or replace function public.group_dashboard(gid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  membership public.group_memberships%rowtype;
  grp public.giving_groups%rowtype;
  round public.giving_rounds%rowtype;
  fund integer;
  voters integer;
  approved_members integer;
  my_allocation integer;
  my_vote_count integer;
  my_balance integer;
  payload jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in to view this group';
  end if;
  select * into membership from public.group_memberships
  where group_id = gid and user_id = auth.uid();
  if membership.user_id is null and not public.is_platform_admin() then
    raise exception 'You do not have access to this group';
  end if;
  select * into grp from public.giving_groups where id = gid;
  select * into round from public.giving_rounds
  where group_id = gid order by created_at desc limit 1;
  select count(*)::int into approved_members
  from public.group_memberships where group_id = gid and status = 'approved';
  select coalesce(balance_cents, 0) into my_balance
  from public.profiles where id = auth.uid();
  fund := 0;
  my_allocation := 0;
  my_vote_count := 0;
  voters := 0;
  if round.id is not null then
    select coalesce(sum(amount_cents), 0)::int into fund
    from public.contribution_allocations where round_id = round.id;
    select coalesce(sum(amount_cents), 0)::int into my_allocation
    from public.contribution_allocations
    where round_id = round.id and user_id = auth.uid();
    select count(*)::int into my_vote_count
    from public.charity_votes where round_id = round.id and user_id = auth.uid();
    select count(distinct user_id)::int into voters
    from public.charity_votes where round_id = round.id;
  end if;
  payload := jsonb_build_object(
    'group', jsonb_build_object(
      'id', grp.id,
      'name', grp.name,
      'description', grp.description,
      'memberLimit', grp.member_limit,
      'fundingLimitCents', grp.funding_limit_cents,
      'inviteToken', case
        when membership.role = 'organiser' or public.is_platform_admin()
        then grp.invite_token else null end,
      'organiserId', grp.organiser_id
    ),
    'membership', case when membership.user_id is null then null else jsonb_build_object(
      'role', membership.role,
      'status', membership.status,
      'joinedAt', membership.joined_at
    ) end,
    'round', case when round.id is null then null else jsonb_build_object(
      'id', round.id,
      'status', round.status,
      'startsAt', round.starts_at,
      'votingClosesAt', round.voting_closes_at,
      'winnerCount', round.winner_count,
      'maxVotesPerMember', round.max_votes_per_member,
      'results', case
        when round.status in ('awaiting_donation', 'completed', 'awaiting_review')
        then round.results else null end,
      'donationCompletedAt', round.donation_completed_at,
      'donationAmountCents', round.donation_amount_cents,
      'donationEvidence', case
        when round.status = 'completed' then round.donation_evidence else null end
    ) end,
    'stats', jsonb_build_object(
      'approvedMembers', approved_members,
      'fundCents', fund,
      'voters', voters,
      'myAllocationCents', my_allocation,
      'myVoteCount', my_vote_count,
      'myBalanceCents', coalesce(my_balance, 0)
    )
  );
  return payload;
end $$;
