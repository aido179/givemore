-- Pilot: contributions are fixed at €1. Expose live vote tallies on the
-- group dashboard so members can see selections as they come in.

update public.charities set logo_url = '/collage/logos/barnardos.svg'
where name = 'Barnardos' and (logo_url is null or logo_url = '');
update public.charities set logo_url = '/collage/logos/focus.svg'
where name = 'Focus Ireland' and (logo_url is null or logo_url = '');
update public.charities set logo_url = '/collage/logos/trocaire.svg'
where name = 'Trócaire' and (logo_url is null or logo_url = '');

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
  if amount_cents is distinct from 100 then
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
  if amount_cents is distinct from 100 then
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

create or replace function public.save_votes(rid uuid, charity_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  round public.giving_rounds%rowtype;
  unique_ids uuid[];
begin
  if auth.uid() is null then
    raise exception 'Sign in to choose charities';
  end if;
  select * into round from public.giving_rounds where id = rid for update;
  if round.id is null then
    raise exception 'Giving round not found';
  end if;
  if round.status <> 'open' then
    raise exception 'Voting is closed for this round';
  end if;
  if not exists(
    select 1 from public.group_memberships
    where group_id = round.group_id and user_id = auth.uid() and status = 'approved'
  ) then
    raise exception 'Only members can vote';
  end if;
  if not exists(
    select 1 from public.contribution_allocations
    where round_id = rid and user_id = auth.uid()
  ) then
    raise exception 'Put your €1 into the group fund before voting';
  end if;
  select array_agg(distinct x) into unique_ids from unnest(coalesce(charity_ids, '{}'::uuid[])) x;
  unique_ids := coalesce(unique_ids, '{}'::uuid[]);
  if coalesce(array_length(unique_ids, 1), 0) > round.max_votes_per_member then
    raise exception 'Choose up to % charities', round.max_votes_per_member;
  end if;
  if exists(
    select 1 from unnest(unique_ids) cid
    where not exists(
      select 1 from public.charities c where c.id = cid and c.status = 'active'
    )
  ) then
    raise exception 'One or more charities are not available for voting';
  end if;
  delete from public.charity_votes where round_id = rid and user_id = auth.uid();
  insert into public.charity_votes (round_id, user_id, charity_id)
  select rid, auth.uid(), cid from unnest(unique_ids) cid;
  perform public.track_engagement('votes_saved', round.group_id, rid,
    jsonb_build_object('count', coalesce(array_length(unique_ids, 1), 0)));
end $$;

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
  vote_tally jsonb;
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
  vote_tally := '[]'::jsonb;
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
    select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.votes desc, t.name), '[]'::jsonb)
    into vote_tally
    from (
      select
        c.id as "charityId",
        c.name,
        c.category,
        c.logo_url as "logoUrl",
        count(v.id)::int as votes
      from public.charities c
      left join public.charity_votes v
        on v.charity_id = c.id and v.round_id = round.id
      where c.status = 'active'
      group by c.id, c.name, c.category, c.logo_url
    ) t;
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
    ),
    'voteTally', vote_tally
  );
  return payload;
end $$;
