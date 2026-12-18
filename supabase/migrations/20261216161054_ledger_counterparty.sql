-- Reshape the balance ledger around a single counterparty
-- (the other party to the transaction): admin | card | group | cause.

alter table public.balance_transactions
  add column if not exists counterparty_type text,
  add column if not exists counterparty_id text,
  add column if not exists period text;

-- Backfill existing rows from round_id → group counterparty.
update public.balance_transactions bt
set
  counterparty_type = 'group',
  counterparty_id = r.group_id::text
from public.giving_rounds r
where bt.round_id = r.id
  and bt.counterparty_type is null;

update public.balance_transactions
set
  counterparty_type = 'admin',
  counterparty_id = created_by::text
where counterparty_type is null
  and kind in ('admin_credit', 'admin_set');

update public.balance_transactions
set counterparty_type = 'admin'
where counterparty_type is null;

alter table public.balance_transactions
  alter column counterparty_type set not null;

alter table public.balance_transactions
  drop constraint if exists balance_transactions_counterparty_type_check;

alter table public.balance_transactions
  add constraint balance_transactions_counterparty_type_check
  check (counterparty_type in ('admin', 'card', 'group', 'cause'));

alter table public.balance_transactions
  drop constraint if exists balance_transactions_kind_check;

alter table public.balance_transactions
  add constraint balance_transactions_kind_check
  check (kind in (
    'admin_credit',
    'admin_set',
    'card_payment',
    'round_allocation',
    'cause_payout'
  ));

alter table public.balance_transactions
  drop constraint if exists balance_transactions_period_check;

alter table public.balance_transactions
  add constraint balance_transactions_period_check
  check (period is null or period ~ '^\d{4}-\d{2}$');

alter table public.balance_transactions
  drop constraint if exists balance_transactions_counterparty_required;

alter table public.balance_transactions
  add constraint balance_transactions_counterparty_required
  check (
    (counterparty_type = 'admin')
    or (counterparty_type <> 'admin' and counterparty_id is not null)
  );

create index if not exists balance_transactions_counterparty
  on public.balance_transactions (counterparty_type, counterparty_id);

create index if not exists balance_transactions_period
  on public.balance_transactions (period)
  where period is not null;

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
      user_id, amount_cents, balance_after_cents, kind,
      counterparty_type, counterparty_id, created_by, note
    ) values (
      member_id, delta, new_balance_cents, 'admin_set',
      'admin', auth.uid()::text, auth.uid(),
      coalesce(nullif(trim(note), ''), 'Admin set balance')
    );
  end if;
  return new_balance_cents;
end $$;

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
    user_id, amount_cents, balance_after_cents, kind,
    counterparty_type, counterparty_id, created_by, note
  ) values (
    member_id, amount_cents, next_balance, 'admin_credit',
    'admin', auth.uid()::text, auth.uid(),
    coalesce(nullif(trim(note), ''), 'Admin credited balance')
  );
  return next_balance;
end $$;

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
    update public.profiles
    set balance_cents = current_balance
    where id = member_id;
    raise exception 'This participant already has an allocation for this round';
  end if;
  insert into public.balance_transactions (
    user_id, amount_cents, balance_after_cents, kind,
    counterparty_type, counterparty_id, round_id, created_by, note
  ) values (
    member_id, -amount_cents, next_balance, 'round_allocation',
    'group', round.group_id::text, rid, auth.uid(),
    'Allocated into giving round'
  );
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object('memberId', member_id, 'amountCents', amount_cents));
  return allocation_id;
end $$;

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
    user_id, amount_cents, balance_after_cents, kind,
    counterparty_type, counterparty_id, round_id, created_by, note
  ) values (
    auth.uid(), -amount_cents, next_balance, 'round_allocation',
    'group', round.group_id::text, rid, auth.uid(),
    'Contributed to giving round'
  );
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object('memberId', auth.uid(), 'amountCents', amount_cents));
  return allocation_id;
end $$;
