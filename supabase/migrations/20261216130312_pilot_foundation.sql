-- Give More pilot: groups, founder-funded allocations, charities, voting, and admin tools.

alter table public.profiles
  add column if not exists is_admin boolean not null default false;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.profiles
    where id = auth.uid() and is_admin
  );
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create table public.charities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text not null check (length(trim(description)) between 1 and 600),
  category text not null check (length(trim(category)) between 1 and 80),
  website text not null check (website ~* '^https?://'),
  registered_number text not null check (length(trim(registered_number)) between 1 and 40),
  logo_url text,
  status text not null default 'active'
    check (status in ('active', 'inactive', 'pending')),
  suggested_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table public.giving_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  organiser_id uuid not null references public.profiles on delete restrict,
  member_limit integer not null default 20 check (member_limit between 2 and 200),
  funding_limit_cents integer not null default 2000
    check (funding_limit_cents between 0 and 10000000),
  invite_token text not null unique
    default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

create table public.group_memberships (
  group_id uuid not null references public.giving_groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role text not null default 'member' check (role in ('organiser', 'member')),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  joined_at timestamptz not null default now(),
  approved_at timestamptz,
  primary key (group_id, user_id)
);

create table public.giving_rounds (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.giving_groups on delete cascade,
  status text not null default 'open'
    check (status in ('open', 'voting_closed', 'awaiting_donation', 'completed', 'awaiting_review')),
  starts_at timestamptz not null default now(),
  voting_closes_at timestamptz not null,
  winner_count integer not null default 3 check (winner_count between 1 and 10),
  max_votes_per_member integer not null default 3
    check (max_votes_per_member between 1 and 10),
  results jsonb,
  finalized_at timestamptz,
  donation_completed_at timestamptz,
  donation_amount_cents integer check (donation_amount_cents is null or donation_amount_cents >= 0),
  donation_evidence text check (donation_evidence is null or length(trim(donation_evidence)) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (voting_closes_at > starts_at)
);

create index giving_rounds_group_created on public.giving_rounds (group_id, created_at desc);

create table public.contribution_allocations (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.giving_rounds on delete cascade,
  group_id uuid not null references public.giving_groups on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  amount_cents integer not null default 100 check (amount_cents > 0),
  allocated_by uuid not null references public.profiles on delete restrict,
  created_at timestamptz not null default now(),
  unique (round_id, user_id)
);

create table public.charity_votes (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.giving_rounds on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  charity_id uuid not null references public.charities on delete restrict,
  created_at timestamptz not null default now(),
  unique (round_id, user_id, charity_id)
);

create index charity_votes_round_user on public.charity_votes (round_id, user_id);

create table public.pilot_interest (
  id uuid primary key default gen_random_uuid(),
  email text not null check (length(email) between 3 and 254),
  name text not null check (length(trim(name)) between 1 and 100),
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now()
);

create table public.group_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  from_existing_member boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now()
);

create table public.contribution_interest (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  group_id uuid not null references public.giving_groups on delete cascade,
  round_id uuid references public.giving_rounds on delete set null,
  amount_cents integer check (amount_cents is null or amount_cents > 0),
  not_interested boolean not null default false,
  created_at timestamptz not null default now(),
  check (not_interested or amount_cents is not null)
);

create table public.feedback_responses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  group_id uuid not null references public.giving_groups on delete cascade,
  round_id uuid references public.giving_rounds on delete set null,
  answers jsonb not null,
  created_at timestamptz not null default now()
);

create table public.engagement_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (length(trim(event_type)) between 1 and 80),
  user_id uuid references public.profiles on delete set null,
  group_id uuid references public.giving_groups on delete set null,
  round_id uuid references public.giving_rounds on delete set null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.charities enable row level security;
alter table public.giving_groups enable row level security;
alter table public.group_memberships enable row level security;
alter table public.giving_rounds enable row level security;
alter table public.contribution_allocations enable row level security;
alter table public.charity_votes enable row level security;
alter table public.pilot_interest enable row level security;
alter table public.group_requests enable row level security;
alter table public.contribution_interest enable row level security;
alter table public.feedback_responses enable row level security;
alter table public.engagement_events enable row level security;

revoke all on table public.charities, public.giving_groups, public.group_memberships,
  public.giving_rounds, public.contribution_allocations, public.charity_votes,
  public.pilot_interest, public.group_requests, public.contribution_interest,
  public.feedback_responses, public.engagement_events
from public, anon, authenticated;

create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.group_memberships
    where group_id = gid and user_id = auth.uid() and status = 'approved'
  );
$$;

create or replace function public.is_group_organiser(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.group_memberships
    where group_id = gid and user_id = auth.uid()
      and status = 'approved' and role = 'organiser'
  );
$$;

revoke all on function public.is_group_member(uuid), public.is_group_organiser(uuid)
from public, anon;
grant execute on function public.is_group_member(uuid), public.is_group_organiser(uuid)
to authenticated;

create or replace function public.track_engagement(
  event text,
  gid uuid default null,
  rid uuid default null,
  details jsonb default '{}'::jsonb
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.engagement_events (event_type, user_id, group_id, round_id, meta)
  values (event, auth.uid(), gid, rid, coalesce(details, '{}'::jsonb));
end $$;

revoke all on function public.track_engagement(text, uuid, uuid, jsonb) from public;
grant execute on function public.track_engagement(text, uuid, uuid, jsonb)
to anon, authenticated;

create or replace function public.register_pilot_interest(
  full_name text,
  contact_email text,
  note text default ''
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare interest_id uuid;
begin
  if length(trim(full_name)) not between 1 and 100 then
    raise exception 'Enter your name';
  end if;
  if length(trim(contact_email)) not between 3 and 254
    or trim(contact_email) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  then
    raise exception 'Enter a valid email';
  end if;
  insert into public.pilot_interest (name, email, note)
  values (trim(full_name), lower(trim(contact_email)), left(coalesce(note, ''), 500))
  returning id into interest_id;
  perform public.track_engagement('pilot_interest', null, null,
    jsonb_build_object('email', lower(trim(contact_email))));
  return interest_id;
end $$;

revoke all on function public.register_pilot_interest(text, text, text) from public;
grant execute on function public.register_pilot_interest(text, text, text)
to anon, authenticated;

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
    jsonb_build_object('token', invite_token));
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
  where g.invite_token = invite_token;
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
  select id, member_limit into gid, limit_count
  from public.giving_groups where invite_token = join_group.invite_token;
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

create or replace function public.my_groups()
returns table (
  id uuid,
  name text,
  description text,
  role text,
  status text,
  member_count integer,
  fund_cents integer,
  round_id uuid,
  round_status text,
  voting_closes_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    g.id,
    g.name,
    g.description,
    m.role,
    m.status,
    (
      select count(*)::int from public.group_memberships gm
      where gm.group_id = g.id and gm.status = 'approved'
    ),
    coalesce((
      select sum(a.amount_cents)::int
      from public.contribution_allocations a
      join public.giving_rounds r on r.id = a.round_id
      where a.group_id = g.id
        and r.status in ('open', 'voting_closed', 'awaiting_donation', 'awaiting_review')
        and r.id = (
          select rr.id from public.giving_rounds rr
          where rr.group_id = g.id
          order by rr.created_at desc limit 1
        )
    ), 0),
    (
      select rr.id from public.giving_rounds rr
      where rr.group_id = g.id
      order by rr.created_at desc limit 1
    ),
    (
      select rr.status from public.giving_rounds rr
      where rr.group_id = g.id
      order by rr.created_at desc limit 1
    ),
    (
      select rr.voting_closes_at from public.giving_rounds rr
      where rr.group_id = g.id
      order by rr.created_at desc limit 1
    )
  from public.giving_groups g
  join public.group_memberships m on m.group_id = g.id
  where m.user_id = auth.uid()
  order by g.created_at desc;
$$;

revoke all on function public.my_groups() from public, anon;
grant execute on function public.my_groups() to authenticated;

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
      'myVoteCount', my_vote_count
    )
  );
  return payload;
end $$;

revoke all on function public.group_dashboard(uuid) from public, anon;
grant execute on function public.group_dashboard(uuid) to authenticated;

create or replace function public.list_group_members(gid uuid)
returns table (
  user_id uuid,
  name text,
  email text,
  role text,
  status text,
  joined_at timestamptz,
  allocation_cents integer,
  has_voted boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare rid uuid;
begin
  if not (public.is_group_organiser(gid) or public.is_platform_admin()) then
    raise exception 'Only organisers can view the full member list';
  end if;
  select id into rid from public.giving_rounds
  where group_id = gid order by created_at desc limit 1;
  return query
  select
    p.id,
    p.name,
    p.email,
    m.role,
    m.status,
    m.joined_at,
    coalesce((
      select a.amount_cents from public.contribution_allocations a
      where a.round_id = rid and a.user_id = m.user_id
    ), 0),
    exists(
      select 1 from public.charity_votes v
      where v.round_id = rid and v.user_id = m.user_id
    )
  from public.group_memberships m
  join public.profiles p on p.id = m.user_id
  where m.group_id = gid
  order by m.joined_at;
end $$;

revoke all on function public.list_group_members(uuid) from public, anon;
grant execute on function public.list_group_members(uuid) to authenticated;

create or replace function public.update_group_details(
  gid uuid,
  group_name text,
  group_description text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (public.is_group_organiser(gid) or public.is_platform_admin()) then
    raise exception 'Only organisers can edit this group';
  end if;
  if length(trim(group_name)) not between 1 and 80 then
    raise exception 'Enter a group name';
  end if;
  update public.giving_groups
  set name = trim(group_name),
      description = left(coalesce(group_description, ''), 500)
  where id = gid;
end $$;

revoke all on function public.update_group_details(uuid, text, text) from public, anon;
grant execute on function public.update_group_details(uuid, text, text) to authenticated;

create or replace function public.list_active_charities(search text default '')
returns table (
  id uuid,
  name text,
  description text,
  category text,
  website text,
  registered_number text,
  logo_url text
)
language sql
security definer
set search_path = public
as $$
  select c.id, c.name, c.description, c.category, c.website, c.registered_number, c.logo_url
  from public.charities c
  where c.status = 'active'
    and (
      search is null or trim(search) = ''
      or c.name ilike '%' || trim(search) || '%'
      or c.category ilike '%' || trim(search) || '%'
      or c.description ilike '%' || trim(search) || '%'
    )
  order by c.name;
$$;

revoke all on function public.list_active_charities(text) from public, anon;
grant execute on function public.list_active_charities(text) to authenticated;

create or replace function public.suggest_charity(
  charity_name text,
  charity_description text,
  charity_category text,
  charity_website text,
  charity_number text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare cid uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to suggest a charity';
  end if;
  insert into public.charities (
    name, description, category, website, registered_number, status, suggested_by
  ) values (
    trim(charity_name),
    trim(charity_description),
    trim(charity_category),
    trim(charity_website),
    trim(charity_number),
    'pending',
    auth.uid()
  ) returning id into cid;
  perform public.track_engagement('charity_suggested', null, null,
    jsonb_build_object('charityId', cid));
  return cid;
end $$;

revoke all on function public.suggest_charity(text, text, text, text, text) from public, anon;
grant execute on function public.suggest_charity(text, text, text, text, text) to authenticated;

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
    raise exception 'Only approved members can vote';
  end if;
  if not exists(
    select 1 from public.contribution_allocations
    where round_id = rid and user_id = auth.uid()
  ) then
    raise exception 'Your founder-funded allocation is not ready yet';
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

revoke all on function public.save_votes(uuid, uuid[]) from public, anon;
grant execute on function public.save_votes(uuid, uuid[]) to authenticated;

create or replace function public.my_votes(rid uuid)
returns table (charity_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare gid uuid;
begin
  select group_id into gid from public.giving_rounds where id = rid;
  if gid is null or not public.is_group_member(gid) then
    raise exception 'You do not have access to this round';
  end if;
  return query
  select v.charity_id from public.charity_votes v
  where v.round_id = rid and v.user_id = auth.uid();
end $$;

revoke all on function public.my_votes(uuid) from public, anon;
grant execute on function public.my_votes(uuid) to authenticated;

create or replace function public.group_history(gid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  total_donated integer;
  completed_rounds integer;
  charities_supported integer;
  rounds jsonb;
begin
  if not (public.is_group_member(gid) or public.is_platform_admin()) then
    raise exception 'You do not have access to this group';
  end if;
  select coalesce(sum(donation_amount_cents), 0)::int into total_donated
  from public.giving_rounds where group_id = gid and status = 'completed';
  select count(*)::int into completed_rounds
  from public.giving_rounds where group_id = gid and status = 'completed';
  select count(distinct (winner->>'charityId'))::int into charities_supported
  from public.giving_rounds r,
    lateral jsonb_array_elements(coalesce(r.results->'winners', '[]'::jsonb)) winner
  where r.group_id = gid and r.status = 'completed';
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb)
  into rounds
  from (
    select
      r.id,
      r.status,
      r.starts_at,
      r.voting_closes_at,
      r.finalized_at,
      r.donation_completed_at,
      r.donation_amount_cents,
      r.donation_evidence,
      r.results,
      (
        select coalesce(sum(a.amount_cents), 0)::int
        from public.contribution_allocations a where a.round_id = r.id
      ) as fund_cents,
      (
        select count(distinct v.user_id)::int
        from public.charity_votes v where v.round_id = r.id
      ) as voters
    from public.giving_rounds r
    where r.group_id = gid
  ) x;
  return jsonb_build_object(
    'totalDonatedCents', total_donated,
    'completedRounds', completed_rounds,
    'charitiesSupported', charities_supported,
    'rounds', rounds
  );
end $$;

revoke all on function public.group_history(uuid) from public, anon;
grant execute on function public.group_history(uuid) to authenticated;

create or replace function public.request_new_group(
  group_name text,
  group_description text default ''
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  request_id uuid;
  existing boolean;
begin
  if auth.uid() is null then
    raise exception 'Sign in to request a group';
  end if;
  existing := exists(
    select 1 from public.group_memberships where user_id = auth.uid()
  );
  insert into public.group_requests (user_id, name, description, from_existing_member)
  values (
    auth.uid(),
    trim(group_name),
    left(coalesce(group_description, ''), 500),
    existing
  ) returning id into request_id;
  perform public.track_engagement('group_request', null, null,
    jsonb_build_object('requestId', request_id, 'fromExistingMember', existing));
  return request_id;
end $$;

revoke all on function public.request_new_group(text, text) from public, anon;
grant execute on function public.request_new_group(text, text) to authenticated;

create or replace function public.submit_contribution_interest(
  gid uuid,
  rid uuid,
  amount_cents integer,
  not_interested boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare interest_id uuid;
begin
  if not public.is_group_member(gid) then
    raise exception 'You do not have access to this group';
  end if;
  if not not_interested and (amount_cents is null or amount_cents <= 0) then
    raise exception 'Choose a monthly amount or say you are not interested';
  end if;
  insert into public.contribution_interest (
    user_id, group_id, round_id, amount_cents, not_interested
  ) values (
    auth.uid(), gid, rid,
    case when not_interested then null else amount_cents end,
    not_interested
  ) returning id into interest_id;
  perform public.track_engagement('contribution_interest', gid, rid,
    jsonb_build_object(
      'amountCents', amount_cents,
      'notInterested', not_interested
    ));
  return interest_id;
end $$;

revoke all on function public.submit_contribution_interest(uuid, uuid, integer, boolean)
from public, anon;
grant execute on function public.submit_contribution_interest(uuid, uuid, integer, boolean)
to authenticated;

create or replace function public.submit_feedback(
  gid uuid,
  rid uuid,
  answers jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare feedback_id uuid;
begin
  if not public.is_group_member(gid) then
    raise exception 'You do not have access to this group';
  end if;
  if jsonb_typeof(answers) is distinct from 'object' then
    raise exception 'Feedback answers are required';
  end if;
  insert into public.feedback_responses (user_id, group_id, round_id, answers)
  values (auth.uid(), gid, rid, answers)
  returning id into feedback_id;
  perform public.track_engagement('feedback_submitted', gid, rid, '{}'::jsonb);
  return feedback_id;
end $$;

revoke all on function public.submit_feedback(uuid, uuid, jsonb) from public, anon;
grant execute on function public.submit_feedback(uuid, uuid, jsonb) to authenticated;

-- Admin functions

create or replace function public.admin_create_group(
  group_name text,
  group_description text,
  organiser_email text,
  member_limit integer,
  funding_limit_cents integer,
  voting_days integer default 7
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  organiser uuid;
  gid uuid;
  rid uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can create groups';
  end if;
  select id into organiser from public.profiles
  where email = lower(trim(organiser_email));
  if organiser is null then
    raise exception 'Create an account for the organiser before creating the group';
  end if;
  insert into public.giving_groups (
    name, description, organiser_id, member_limit, funding_limit_cents
  ) values (
    trim(group_name),
    left(coalesce(group_description, ''), 500),
    organiser,
    member_limit,
    funding_limit_cents
  ) returning id into gid;
  insert into public.group_memberships (group_id, user_id, role, status, approved_at)
  values (gid, organiser, 'organiser', 'approved', now())
  on conflict (group_id, user_id) do update
    set role = 'organiser', status = 'approved', approved_at = now();
  insert into public.giving_rounds (group_id, voting_closes_at)
  values (gid, now() + make_interval(days => greatest(voting_days, 1)))
  returning id into rid;
  perform public.track_engagement('group_created', gid, rid, '{}'::jsonb);
  return gid;
end $$;

revoke all on function public.admin_create_group(text, text, text, integer, integer, integer)
from public, anon;
grant execute on function public.admin_create_group(text, text, text, integer, integer, integer)
to authenticated;

create or replace function public.admin_update_group_limits(
  gid uuid,
  member_limit integer,
  funding_limit_cents integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can update funding limits';
  end if;
  update public.giving_groups
  set member_limit = admin_update_group_limits.member_limit,
      funding_limit_cents = admin_update_group_limits.funding_limit_cents
  where id = gid;
end $$;

revoke all on function public.admin_update_group_limits(uuid, integer, integer)
from public, anon;
grant execute on function public.admin_update_group_limits(uuid, integer, integer)
to authenticated;

create or replace function public.admin_approve_member(gid uuid, member_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can approve participants';
  end if;
  update public.group_memberships
  set status = 'approved', approved_at = now()
  where group_id = gid and user_id = member_id;
  if not found then
    raise exception 'Membership not found';
  end if;
  perform public.track_engagement('member_approved', gid, null,
    jsonb_build_object('memberId', member_id));
end $$;

revoke all on function public.admin_approve_member(uuid, uuid) from public, anon;
grant execute on function public.admin_approve_member(uuid, uuid) to authenticated;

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
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can allocate founder funding';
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
    raise exception 'Approve the participant before allocating founder funding';
  end if;
  select coalesce(sum(amount_cents), 0)::int into used
  from public.contribution_allocations where group_id = grp.id;
  if used + amount_cents > grp.funding_limit_cents then
    raise exception 'This allocation would exceed the group funding limit';
  end if;
  insert into public.contribution_allocations (
    round_id, group_id, user_id, amount_cents, allocated_by
  ) values (rid, round.group_id, member_id, amount_cents, auth.uid())
  on conflict (round_id, user_id) do nothing
  returning id into allocation_id;
  if allocation_id is null then
    raise exception 'This participant already has an allocation for this round';
  end if;
  perform public.track_engagement('allocation_created', round.group_id, rid,
    jsonb_build_object('memberId', member_id, 'amountCents', amount_cents));
  return allocation_id;
end $$;

revoke all on function public.admin_allocate_contribution(uuid, uuid, integer)
from public, anon;
grant execute on function public.admin_allocate_contribution(uuid, uuid, integer)
to authenticated;

create or replace function public.admin_create_round(
  gid uuid,
  voting_days integer default 7,
  winner_count integer default 3,
  max_votes_per_member integer default 3
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare rid uuid;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can create giving rounds';
  end if;
  if exists(
    select 1 from public.giving_rounds
    where group_id = gid and status in ('open', 'voting_closed', 'awaiting_donation', 'awaiting_review')
  ) then
    raise exception 'Finish the current giving round before starting another';
  end if;
  insert into public.giving_rounds (
    group_id, voting_closes_at, winner_count, max_votes_per_member
  ) values (
    gid,
    now() + make_interval(days => greatest(voting_days, 1)),
    winner_count,
    max_votes_per_member
  ) returning id into rid;
  return rid;
end $$;

revoke all on function public.admin_create_round(uuid, integer, integer, integer)
from public, anon;
grant execute on function public.admin_create_round(uuid, integer, integer, integer)
to authenticated;

create or replace function public.admin_close_voting(rid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can close voting';
  end if;
  update public.giving_rounds
  set status = 'voting_closed'
  where id = rid and status = 'open';
  if not found then
    raise exception 'Only open rounds can be closed for voting';
  end if;
end $$;

revoke all on function public.admin_close_voting(uuid) from public, anon;
grant execute on function public.admin_close_voting(uuid) to authenticated;

create or replace function public.admin_preview_results(rid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  round public.giving_rounds%rowtype;
  fund integer;
  voters integer;
  ranked jsonb;
  winners jsonb := '[]'::jsonb;
  winner_ids uuid[] := '{}';
  share integer;
  remainder integer;
  i integer;
  ranked_count integer;
  threshold_votes integer;
  tied uuid[];
  pick uuid;
  seed text;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can preview results';
  end if;
  select * into round from public.giving_rounds where id = rid;
  if round.id is null then
    raise exception 'Giving round not found';
  end if;
  select coalesce(sum(amount_cents), 0)::int into fund
  from public.contribution_allocations where round_id = rid;
  select count(distinct user_id)::int into voters
  from public.charity_votes where round_id = rid;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb), '[]'::jsonb)
  into ranked
  from (
    select c.id as "charityId", c.name, count(v.id)::int as votes
    from public.charity_votes v
    join public.charities c on c.id = v.charity_id
    where v.round_id = rid
    group by c.id, c.name
    order by count(v.id) desc, c.name
  ) x;
  ranked_count := jsonb_array_length(ranked);
  if ranked_count = 0 then
    return jsonb_build_object(
      'status', 'awaiting_review',
      'fundCents', fund,
      'voters', voters,
      'winners', '[]'::jsonb,
      'ranked', ranked,
      'note', 'No votes were cast. Leave this round for administrator review.'
    );
  end if;
  if ranked_count <= round.winner_count then
    winners := ranked;
  else
    threshold_votes := (ranked->(round.winner_count - 1)->>'votes')::int;
    for i in 0..ranked_count - 1 loop
      if (ranked->i->>'votes')::int > threshold_votes then
        winners := winners || jsonb_build_array(ranked->i);
        winner_ids := winner_ids || array[(ranked->i->>'charityId')::uuid];
      elsif (ranked->i->>'votes')::int = threshold_votes then
        tied := array_append(coalesce(tied, '{}'::uuid[]), (ranked->i->>'charityId')::uuid);
      end if;
    end loop;
    while coalesce(array_length(winner_ids, 1), 0) < round.winner_count
      and coalesce(array_length(tied, 1), 0) > 0
    loop
      seed := rid::text || ':' || array_to_string(tied, ',') || ':' ||
        coalesce(array_length(winner_ids, 1), 0)::text;
      pick := tied[1 + (abs(hashtextextended(seed, 0)) % array_length(tied, 1))];
      winners := winners || (
        select jsonb_build_array(item)
        from jsonb_array_elements(ranked) item
        where item->>'charityId' = pick::text
        limit 1
      );
      winner_ids := winner_ids || array[pick];
      tied := array_remove(tied, pick);
    end loop;
  end if;
  ranked_count := jsonb_array_length(winners);
  share := fund / ranked_count;
  remainder := fund - (share * ranked_count);
  winners := (
    select jsonb_agg(
      winner || jsonb_build_object(
        'allocationCents',
        share + case when ordinality <= remainder then 1 else 0 end
      )
      order by ordinality
    )
    from jsonb_array_elements(winners) with ordinality as x(winner, ordinality)
  );
  return jsonb_build_object(
    'status', 'awaiting_donation',
    'fundCents', fund,
    'voters', voters,
    'winners', winners,
    'ranked', ranked,
    'tieBreakSeed', rid::text
  );
end $$;

revoke all on function public.admin_preview_results(uuid) from public, anon;
grant execute on function public.admin_preview_results(uuid) to authenticated;

create or replace function public.admin_finalize_round(rid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare payload jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can finalise rounds';
  end if;
  payload := public.admin_preview_results(rid);
  update public.giving_rounds
  set status = payload->>'status',
      results = payload,
      finalized_at = now()
  where id = rid and status in ('voting_closed', 'awaiting_review');
  if not found then
    raise exception 'Close voting before finalising results';
  end if;
  return payload;
end $$;

revoke all on function public.admin_finalize_round(uuid) from public, anon;
grant execute on function public.admin_finalize_round(uuid) to authenticated;

create or replace function public.admin_record_donation(
  rid uuid,
  amount_cents integer,
  evidence text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can record donations';
  end if;
  if amount_cents is null or amount_cents < 0 then
    raise exception 'Enter the donated amount in cents';
  end if;
  if evidence is null or length(trim(evidence)) not between 1 and 2000 then
    raise exception 'Record evidence of the completed donations';
  end if;
  update public.giving_rounds
  set status = 'completed',
      donation_amount_cents = amount_cents,
      donation_evidence = trim(evidence),
      donation_completed_at = now()
  where id = rid and status = 'awaiting_donation';
  if not found then
    raise exception 'Confirm round results before recording donations';
  end if;
end $$;

revoke all on function public.admin_record_donation(uuid, integer, text) from public, anon;
grant execute on function public.admin_record_donation(uuid, integer, text) to authenticated;

create or replace function public.admin_set_charity_status(
  charity_id uuid,
  next_status text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can manage charities';
  end if;
  if next_status not in ('active', 'inactive', 'pending') then
    raise exception 'Invalid charity status';
  end if;
  update public.charities set status = next_status where id = charity_id;
  if not found then
    raise exception 'Charity not found';
  end if;
end $$;

revoke all on function public.admin_set_charity_status(uuid, text) from public, anon;
grant execute on function public.admin_set_charity_status(uuid, text) to authenticated;

create or replace function public.admin_upsert_charity(
  charity_name text,
  charity_description text,
  charity_category text,
  charity_website text,
  charity_number text,
  charity_status text default 'active',
  charity_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare cid uuid := charity_id;
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can manage charities';
  end if;
  if cid is null then
    insert into public.charities (
      name, description, category, website, registered_number, status
    ) values (
      trim(charity_name), trim(charity_description), trim(charity_category),
      trim(charity_website), trim(charity_number), charity_status
    ) returning id into cid;
  else
    update public.charities set
      name = trim(charity_name),
      description = trim(charity_description),
      category = trim(charity_category),
      website = trim(charity_website),
      registered_number = trim(charity_number),
      status = charity_status
    where id = cid;
  end if;
  return cid;
end $$;

revoke all on function public.admin_upsert_charity(text, text, text, text, text, text, uuid)
from public, anon;
grant execute on function public.admin_upsert_charity(text, text, text, text, text, text, uuid)
to authenticated;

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
      select jsonb_agg(row_to_json(x)::jsonb order by x.created_at)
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

revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

create or replace function public.admin_list_charities()
returns setof public.charities
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Only the platform administrator can manage charities';
  end if;
  return query select * from public.charities order by status, name;
end $$;

revoke all on function public.admin_list_charities() from public, anon;
grant execute on function public.admin_list_charities() to authenticated;

create or replace function public.admin_list_pending_members()
returns table (
  group_id uuid,
  group_name text,
  user_id uuid,
  name text,
  email text,
  joined_at timestamptz,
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
    m.joined_at,
    (
      select r.id from public.giving_rounds r
      where r.group_id = g.id and r.status = 'open'
      order by r.created_at desc limit 1
    )
  from public.group_memberships m
  join public.giving_groups g on g.id = m.group_id
  join public.profiles p on p.id = m.user_id
  where m.status = 'pending'
  order by m.joined_at;
end $$;

revoke all on function public.admin_list_pending_members() from public, anon;
grant execute on function public.admin_list_pending_members() to authenticated;

insert into public.charities (name, description, category, website, registered_number, status)
values
  (
    'Barnardos',
    'Supports children and families across Ireland with early intervention, education and family services.',
    'Children and families',
    'https://www.barnardos.ie',
    '20010027',
    'active'
  ),
  (
    'Irish Cancer Society',
    'Funds cancer research, patient support and advocacy for people affected by cancer in Ireland.',
    'Health and medical research',
    'https://www.cancer.ie',
    '20009502',
    'active'
  ),
  (
    'Focus Ireland',
    'Works with people who are homeless or at risk of losing their home across Ireland.',
    'Poverty and homelessness',
    'https://www.focusireland.ie',
    '20007220',
    'active'
  ),
  (
    'ISPCC / Childline',
    'Provides Childline and advocacy services for children and young people.',
    'Children and families',
    'https://www.ispcc.ie',
    '20007225',
    'active'
  ),
  (
    'Trócaire',
    'Works with communities overseas and in Ireland to tackle poverty, injustice and humanitarian crises.',
    'International humanitarian aid',
    'https://www.trocaire.org',
    '20204842',
    'active'
  ),
  (
    'Dublin Society for Prevention of Cruelty to Animals',
    'Rescues and rehomes animals and promotes animal welfare in the Dublin region.',
    'Animals',
    'https://www.dspca.ie',
    '20011267',
    'active'
  ),
  (
    'Irish Wildlife Trust',
    'Protects Ireland’s wildlife and wild places through conservation, education and advocacy.',
    'Environment and climate',
    'https://iwt.ie',
    '20010966',
    'active'
  ),
  (
    'Alone',
    'Supports older people who are lonely, isolated or struggling to age at home.',
    'Community support',
    'https://alone.ie',
    '20020990',
    'active'
  );
