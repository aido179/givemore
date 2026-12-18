import { useEffect, useState } from "react";
import {
  Copy,
  History,
  MessageSquareHeart,
  Share2,
  Users,
} from "lucide-react";
import { CharityVoteCollage } from "./CharityVoteCollage";
import { eurosFromCents } from "./lib/money";
import {
  INVITE_SHARE_TEXT,
  navigate,
  pathFor,
  whatsappShareUrl,
} from "./lib/routes";
import { remainingLabel } from "./lib/voting";
import { supabase } from "./supabase";
import type { Charity, Dashboard } from "./types";

export function GroupDashboard({
  groupId,
  onNotice,
  onBalanceChange,
}: {
  groupId: string;
  onNotice: (message: string) => void;
  onBalanceChange?: () => void;
}) {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [charities, setCharities] = useState<Charity[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [membersOpen, setMembersOpen] = useState(false);
  const [busyAllocate, setBusyAllocate] = useState(false);
  const [busyVote, setBusyVote] = useState(false);
  const [members, setMembers] = useState<
    {
      user_id: string;
      name: string;
      email: string;
      role: string;
      status: string;
      allocation_cents: number;
      has_voted: boolean;
    }[]
  >([]);

  async function load() {
    if (!supabase) return;
    const [dashboard, directory] = await Promise.all([
      supabase.rpc("group_dashboard", { gid: groupId }),
      supabase.rpc("list_active_charities", { search: "" }),
    ]);
    if (dashboard.error) {
      setError(dashboard.error.message);
      return;
    }
    const payload = dashboard.data as Dashboard;
    setDash(payload);
    setNameDraft(payload.group.name);
    setDescriptionDraft(payload.group.description);
    setCharities((directory.data || []) as Charity[]);
    setError("");
    if (payload.round?.id) {
      const votes = await supabase.rpc("my_votes", {
        rid: payload.round.id,
      });
      if (!votes.error && votes.data) {
        setSelected(
          votes.data.map((row: { charity_id: string }) => row.charity_id),
        );
      }
    } else {
      setSelected([]);
    }
  }

  useEffect(() => {
    void load();
  }, [groupId]);

  async function saveVotes(next: string[]) {
    if (!supabase || !dash?.round) return;
    setBusyVote(true);
    const { error: voteError } = await supabase.rpc("save_votes", {
      rid: dash.round.id,
      charity_ids: next,
    });
    setBusyVote(false);
    if (voteError) {
      onNotice(voteError.message);
      void load();
      return;
    }
    setSelected(next);
    void load();
  }

  if (error) {
    return (
      <div className="page">
        <p className="notice" role="status">
          {error}
        </p>
      </div>
    );
  }
  if (!dash) {
    return (
      <div className="page">
        <p>Loading group…</p>
      </div>
    );
  }

  const inviteUrl = dash.group.inviteToken
    ? `${window.location.origin}${pathFor({
        name: "invite",
        token: dash.group.inviteToken,
      })}`
    : "";
  const isMember = dash.membership?.status === "approved";
  const roundOpen = dash.round?.status === "open";
  const needsAllocate =
    isMember &&
    roundOpen &&
    dash.stats.myAllocationCents === 0;
  const canVote =
    isMember && roundOpen && dash.stats.myAllocationCents > 0;
  const isOrganiser =
    dash.membership?.role === "organiser" || Boolean(dash.group.inviteToken);
  const maxVotes = dash.round?.maxVotesPerMember ?? 3;
  const voteTally = dash.voteTally || [];

  if (needsAllocate) {
    const canAfford = (dash.stats.myBalanceCents ?? 0) >= 100;
    return (
      <div className="page group-page">
        <section className="allocate-stage" aria-labelledby="allocate-heading">
          <p className="eyebrow">{dash.group.name}</p>
          <h1 id="allocate-heading">Put your €1 in</h1>
          <p className="allocate-lede">
            Every pilot member places €1 into the shared fund, then chooses
            charities together.
          </p>

          <div className="allocate-amount" aria-hidden="true">
            <span className="allocate-euro">€1</span>
          </div>

          <div className="allocate-flow" aria-label="From your balance into the group fund">
            <div className="allocate-flow-side">
              <span className="allocate-flow-label">Your balance</span>
              <strong>{eurosFromCents(dash.stats.myBalanceCents ?? 0)}</strong>
            </div>
            <div className="allocate-flow-arrow" aria-hidden="true">
              <span />
            </div>
            <div className="allocate-flow-side">
              <span className="allocate-flow-label">Group fund</span>
              <strong>{eurosFromCents(dash.stats.fundCents)}</strong>
            </div>
          </div>

          {canAfford ? (
            <button
              className="primary allocate-cta"
              disabled={busyAllocate || !dash.round}
              onClick={async () => {
                if (!supabase || !dash.round) return;
                setBusyAllocate(true);
                const { error: contributeError } = await supabase.rpc(
                  "contribute_to_round",
                  { rid: dash.round.id, amount_cents: 100 },
                );
                setBusyAllocate(false);
                if (contributeError) onNotice(contributeError.message);
                else {
                  onNotice("€1 moved into this group’s fund.");
                  onBalanceChange?.();
                  void load();
                }
              }}
            >
              {busyAllocate ? "Moving €1…" : "Add €1 to the group fund"}
            </button>
          ) : (
            <p className="notice allocate-blocked">
              Your balance is empty. Ask the pilot administrator for a top-up
              before you can join this round.
            </p>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="page group-page">
      <section className="fund-hero">
        <p className="eyebrow">Giving group</p>
        <h1>{dash.group.name}</h1>
        <p className="fund-amount">{eurosFromCents(dash.stats.fundCents)}</p>
        <p className="fund-label">raised together</p>
        <p className="meta">
          {dash.stats.approvedMembers} member
          {dash.stats.approvedMembers === 1 ? "" : "s"}
          {dash.round
            ? ` · ${dash.round.winnerCount} charities to support`
            : ""}
        </p>
        {dash.round?.status === "open" && (
          <p className="deadline">
            {remainingLabel(dash.round.votingClosesAt)}
          </p>
        )}
        {dash.round && dash.round.status !== "open" && (
          <p className="deadline">
            Round status: {dash.round.status.replaceAll("_", " ")}
          </p>
        )}
      </section>

      {isMember && (
        <p className="notice">
          Available balance:{" "}
          <strong>{eurosFromCents(dash.stats.myBalanceCents ?? 0)}</strong>
          {dash.stats.myAllocationCents > 0
            ? ` · ${eurosFromCents(dash.stats.myAllocationCents)} in this round`
            : ""}
        </p>
      )}

      {canVote && (
        <section className="vote-section">
          <div className="vote-section-head">
            <div>
              <p className="eyebrow">Choose charities</p>
              <h2>Tap up to {maxVotes}</h2>
              <p>
                Your selections save as you tap. The group can see live vote
                counts below.
              </p>
            </div>
            <p className="meta">
              {selected.length} of {maxVotes} selected
              {busyVote ? " · saving…" : ""}
            </p>
          </div>
          <CharityVoteCollage
            charities={charities}
            selected={selected}
            maxVotes={maxVotes}
            voteTally={voteTally}
            disabled={busyVote}
            onToggle={(charityId) => {
              if (selected.includes(charityId)) {
                void saveVotes(selected.filter((id) => id !== charityId));
                return;
              }
              if (selected.length >= maxVotes) return;
              void saveVotes([...selected, charityId]);
            }}
          />
        </section>
      )}

      {voteTally.length > 0 && (
        <section className="panel">
          <h2>Votes</h2>
          <p className="meta">
            {dash.stats.voters} of {dash.stats.approvedMembers} members have
            voted
            {dash.stats.myVoteCount
              ? ` · you selected ${dash.stats.myVoteCount}`
              : ""}
          </p>
          <div className="progress-bar" aria-hidden="true">
            <span
              style={{
                width: `${
                  dash.stats.approvedMembers
                    ? Math.min(
                        100,
                        (dash.stats.voters / dash.stats.approvedMembers) * 100,
                      )
                    : 0
                }%`,
              }}
            />
          </div>
          <ul className="winner-list">
            {voteTally
              .slice()
              .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name))
              .map((row) => (
                <li key={row.charityId}>
                  <strong>{row.name}</strong>
                  <span>
                    {row.votes} vote{row.votes === 1 ? "" : "s"}
                    {selected.includes(row.charityId) ? " · yours" : ""}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {dash.round?.results && (
        <section className="panel">
          <h2>Round results</h2>
          <p>
            {eurosFromCents(dash.round.results.fundCents)} allocated across{" "}
            {dash.round.results.winners.length || "no"} winning charities.
          </p>
          <ul className="winner-list">
            {dash.round.results.winners.map((winner) => (
              <li key={winner.charityId}>
                <strong>{winner.name}</strong>
                <span>
                  {eurosFromCents(winner.allocationCents)} · {winner.votes} vote
                  {winner.votes === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
          {dash.round.status === "completed" ? (
            <p className="fine-print">
              Donations completed
              {dash.round.donationCompletedAt
                ? ` on ${new Date(dash.round.donationCompletedAt).toLocaleDateString("en-IE")}`
                : ""}
              {dash.round.donationEvidence
                ? `. ${dash.round.donationEvidence}`
                : "."}
            </p>
          ) : (
            <p className="fine-print">
              Allocated amounts are confirmed for this round. External donations
              are recorded when the administrator completes them.
            </p>
          )}
        </section>
      )}

      <nav className="action-grid">
        <button onClick={() => navigate({ name: "history", id: groupId })}>
          <History size={18} /> Impact history
        </button>
        {isOrganiser && (
          <button
            onClick={async () => {
              if (!supabase) return;
              setMembersOpen(true);
              const { data, error: memberError } = await supabase.rpc(
                "list_group_members",
                { gid: groupId },
              );
              if (memberError) onNotice(memberError.message);
              else setMembers(data || []);
            }}
          >
            <Users size={18} /> Members
          </button>
        )}
        {inviteUrl && (
          <>
            <a
              className="action-link"
              href={whatsappShareUrl(inviteUrl)}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                void supabase?.rpc("track_engagement", {
                  event: "invite_shared",
                  gid: groupId,
                  details: { channel: "whatsapp" },
                });
              }}
            >
              <Share2 size={18} /> Share on WhatsApp
            </a>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `${INVITE_SHARE_TEXT}\n\n${inviteUrl}`,
                  );
                  void supabase?.rpc("track_engagement", {
                    event: "invite_shared",
                    gid: groupId,
                    details: { channel: "copy" },
                  });
                  onNotice("Invitation text copied.");
                } catch {
                  onNotice("Copy the invitation link from the address above.");
                }
              }}
            >
              <Copy size={18} /> Copy invite
            </button>
          </>
        )}
        <button onClick={() => navigate({ name: "request-group" })}>
          <MessageSquareHeart size={18} /> Request another group
        </button>
      </nav>

      {isOrganiser && (
        <section className="panel">
          <h2>Group details</h2>
          <form
            className="stack-form"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!supabase) return;
              const { error: saveError } = await supabase.rpc(
                "update_group_details",
                {
                  gid: groupId,
                  group_name: nameDraft,
                  group_description: descriptionDraft,
                },
              );
              if (saveError) onNotice(saveError.message);
              else {
                onNotice("Group updated.");
                void load();
              }
            }}
          >
            <label>
              Name
              <input
                value={nameDraft}
                onChange={(event) => setNameDraft(event.target.value)}
                maxLength={80}
                required
              />
            </label>
            <label>
              Description
              <textarea
                value={descriptionDraft}
                onChange={(event) => setDescriptionDraft(event.target.value)}
                maxLength={500}
                rows={3}
              />
            </label>
            <button className="secondary">Save group details</button>
          </form>
          {inviteUrl && (
            <p className="fine-print break-all">Invite link: {inviteUrl}</p>
          )}
        </section>
      )}

      {membersOpen && (
        <section className="panel">
          <h2>Members</h2>
          <ul className="member-list">
            {members.map((member) => (
              <li key={member.user_id}>
                <div>
                  <strong>{member.name}</strong>
                  <span>
                    {member.role}
                    {member.has_voted ? " · voted" : ""}
                  </span>
                </div>
                <span>{eurosFromCents(member.allocation_cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
