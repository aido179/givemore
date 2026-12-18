-- Fix admin_overview: order by the aliased createdAt column, not created_at.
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
    'pendingMembers', (
      select count(*)::int from public.group_memberships where status = 'pending'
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
            select count(*)::int from public.group_memberships m
            where m.group_id = g.id and m.status = 'pending'
          ) as "pendingMembers",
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
