export type Profile = {
  id: string;
  name: string;
  email: string;
  is_admin?: boolean;
  balance_cents?: number;
};

export type GroupSummary = {
  id: string;
  name: string;
  description: string;
  role: string;
  status: string;
  member_count: number;
  fund_cents: number;
  round_id: string | null;
  round_status: string | null;
  voting_closes_at: string | null;
};

export type Charity = {
  id: string;
  name: string;
  description: string;
  category: string;
  website: string;
  registered_number: string;
  logo_url: string | null;
  status?: string;
};

export type Dashboard = {
  group: {
    id: string;
    name: string;
    description: string;
    memberLimit: number;
    fundingLimitCents: number;
    inviteToken: string | null;
    organiserId: string;
  };
  membership: {
    role: string;
    status: string;
    joinedAt: string;
  } | null;
  round: {
    id: string;
    status: string;
    startsAt: string;
    votingClosesAt: string;
    winnerCount: number;
    maxVotesPerMember: number;
    results: RoundResults | null;
    donationCompletedAt: string | null;
    donationAmountCents: number | null;
    donationEvidence: string | null;
  } | null;
  stats: {
    approvedMembers: number;
    fundCents: number;
    voters: number;
    myAllocationCents: number;
    myVoteCount: number;
    myBalanceCents: number;
  };
  voteTally?: {
    charityId: string;
    name: string;
    category: string;
    logoUrl: string | null;
    votes: number;
  }[];
};

export type RoundResults = {
  status: string;
  fundCents: number;
  voters: number;
  winners: {
    charityId: string;
    name: string;
    votes: number;
    allocationCents: number;
  }[];
  ranked?: {
    charityId: string;
    name: string;
    votes: number;
  }[];
  note?: string;
};

export type InvitePreview = {
  group_id: string;
  group_name: string;
  description: string;
  organiser_name: string;
  member_limit: number;
  member_count: number;
  spots_left: number;
};
