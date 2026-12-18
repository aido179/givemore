-- Drop membership approval. Invite joins are immediate; capacity is the
-- member_limit. Admins can remove participants when needed.

update public.group_memberships
set status = 'approved',
    approved_at = coalesce(approved_at, now())
where status = 'pending';

alter table public.group_memberships
  alter column status set default 'approved';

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
      where m.group_id = g.id and m.status = 'approved'),
    greatest(
      0,
      g.member_limit - (
        select count(*)::int from public.group_memberships m
        where m.group_id = g.id and m.status = 'approved'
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
  where group_id = gid and status = 'approved';
  if current_count >= limit_count
    and not exists(
      select 1 from public.group_memberships
      where group_id = gid and user_id = auth.uid() and status = 'approved'
    )
  then
    raise exception 'This group is full. Ask the organiser for another invitation later.';
  end if;
  insert into public.group_memberships (
    group_id, user_id, role, status, approved_at
  ) values (
    gid, auth.uid(), 'member', 'approved', now()
  )
  on conflict (group_id, user_id) do update
  set status = 'approved',
      approved_at = coalesce(public.group_memberships.approved_at, now())
  where public.group_memberships.status is distinct from 'approved';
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

create or replace function public.admin_remove_member(gid uuid, member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  member_role text;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can remove participants';
  end if;
  select role into member_role
  from public.group_memberships
  where group_id = gid and user_id = member_id;
  if member_role is null then
    raise exception 'Membership not found';
  end if;
  if member_role = 'organiser' then
    raise exception 'Remove the group instead of removing its organiser';
  end if;
  delete from public.group_memberships
  where group_id = gid and user_id = member_id;
  perform public.track_engagement('member_removed', gid, null,
    jsonb_build_object('memberId', member_id));
end $$;

revoke all on function public.admin_remove_member(uuid, uuid) from public, anon;
grant execute on function public.admin_remove_member(uuid, uuid) to authenticated;

drop function if exists public.admin_approve_member(uuid, uuid);
drop function if exists public.admin_list_pending_members();

create or replace function public.admin_list_members()
returns table (
  group_id uuid,
  group_name text,
  user_id uuid,
  name text,
  email text,
  role text,
  joined_at timestamptz,
  balance_cents integer,
  round_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can review memberships';
  end if;
  return query
  select
    g.id,
    g.name,
    p.id,
    p.name,
    p.email,
    m.role,
    m.joined_at,
    p.balance_cents,
    (
      select r.id from public.giving_rounds r
      where r.group_id = g.id and r.status = 'open'
      order by r.created_at desc limit 1
    )
  from public.group_memberships m
  join public.giving_groups g on g.id = m.group_id
  join public.profiles p on p.id = m.user_id
  where m.status = 'approved'
  order by g.name, m.joined_at;
end $$;

revoke all on function public.admin_list_members() from public, anon;
grant execute on function public.admin_list_members() to authenticated;

create or replace function public.admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can view pilot analytics';
  end if;
  return jsonb_build_object(
    'accountsCreated', (select count(*)::int from public.profiles),
    'pilotInterest', (select count(*)::int from public.pilot_interest),
    'groups', (select count(*)::int from public.giving_groups),
    'approvedMembers', (
      select count(*)::int from public.group_memberships where status = 'approved'
    ),
    'allocationsCents', (
      select coalesce(sum(amount_cents), 0)::int from public.contribution_allocations
    ),
    'votesSubmitted', (
      select count(*)::int from (
        select 1 from public.charity_votes group by round_id, user_id
      ) vote_ballots
    ),
    'inviteOpened', (
      select count(*)::int from public.engagement_events where event_type = 'invite_opened'
    ),
    'groupJoins', (
      select count(*)::int from public.engagement_events where event_type = 'group_join'
    ),
    'inviteShares', (
      select count(*)::int from public.engagement_events where event_type = 'invite_shared'
    ),
    'groupRequests', (select count(*)::int from public.group_requests),
    'contributionInterest', (select count(*)::int from public.contribution_interest),
    'feedback', (select count(*)::int from public.feedback_responses),
    'donatedCents', (
      select coalesce(sum(donation_amount_cents), 0)::int
      from public.giving_rounds where status = 'completed'
    ),
    'pendingCharities', (
      select count(*)::int from public.charities where status = 'pending'
    ),
    'groupsDetail', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb order by x."createdAt")
      from (
        select
          g.id,
          g.name,
          g.member_limit,
          g.funding_limit_cents as "fundingLimitCents",
          g.invite_token as "inviteToken",
          g.created_at as "createdAt",
          (
            select count(*)::int from public.group_memberships m
            where m.group_id = g.id and m.status = 'approved'
          ) as "approvedMembers",
          (
            select coalesce(sum(a.amount_cents), 0)::int
            from public.contribution_allocations a where a.group_id = g.id
          ) as "allocatedCents",
          (
            select r.status from public.giving_rounds r
            where r.group_id = g.id order by r.created_at desc limit 1
          ) as "roundStatus",
          (
            select r.id from public.giving_rounds r
            where r.group_id = g.id order by r.created_at desc limit 1
          ) as "roundId"
        from public.giving_groups g
      ) x
    ), '[]'::jsonb),
    'contributionInterestAmounts', coalesce((
      select jsonb_agg(amount_cents order by created_at)
      from public.contribution_interest
      where not not_interested and amount_cents is not null
    ), '[]'::jsonb)
  );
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
