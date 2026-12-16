import { useEffect, useState } from "react";
import {
  Copy,
  History,
  MessageSquareHeart,
  Share2,
  Users,
  Vote,
} from "lucide-react";
import { eurosFromCents } from "./lib/money";
import {
  INVITE_SHARE_TEXT,
  navigate,
  pathFor,
  whatsappShareUrl,
} from "./lib/routes";
import { remainingLabel } from "./lib/voting";
import { supabase } from "./supabase";
import type { Dashboard } from "./types";

export function GroupDashboard({
  groupId,
  onNotice,
}: {
  groupId: string;
  onNotice: (message: string) => void;
}) {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [membersOpen, setMembersOpen] = useState(false);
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
    const { data, error: loadError } = await supabase.rpc("group_dashboard", {
      gid: groupId,
    });
    if (loadError) setError(loadError.message);
    else {
      const payload = data as Dashboard;
      setDash(payload);
      setNameDraft(payload.group.name);
      setDescriptionDraft(payload.group.description);
      setError("");
    }
  }

  useEffect(() => {
    void load();
  }, [groupId]);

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
  const pending = dash.membership?.status === "pending";
  const approved = dash.membership?.status === "approved";
  const canVote =
    approved &&
    dash.round?.status === "open" &&
    dash.stats.myAllocationCents > 0;
  const isOrganiser =
    dash.membership?.role === "organiser" || Boolean(dash.group.inviteToken);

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

      {pending && (
        <p className="notice">
          You’ve joined this group. A platform administrator still needs to
          approve your place before a founder-funded allocation can be added.
        </p>
      )}

      {approved && dash.stats.myAllocationCents > 0 && (
        <p className="notice">
          Your {eurosFromCents(dash.stats.myAllocationCents)} pilot contribution
          has been provided by the founder of givemore.ie. You decide which
          charities it supports.
        </p>
      )}

      {approved &&
        dash.stats.myAllocationCents === 0 &&
        dash.round?.status === "open" && (
          <p className="notice">
            You’re approved. Your founder-funded allocation will appear here
            once the administrator adds it to this round.
          </p>
        )}

      <div className="progress-card">
        <div>
          <strong>Voting participation</strong>
          <p>
            {dash.stats.voters} of {dash.stats.approvedMembers} members have
            chosen charities
            {dash.stats.myVoteCount
              ? ` · you selected ${dash.stats.myVoteCount}`
              : ""}
          </p>
        </div>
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
      </div>

      {canVote && (
        <button
          className="primary wide"
          onClick={() => navigate({ name: "vote", id: groupId })}
        >
          <Vote size={18} />
          {dash.stats.myVoteCount
            ? "Update your charities"
            : "Choose charities"}
        </button>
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
                    {member.role} · {member.status}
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
