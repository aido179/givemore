import { useEffect, useState } from "react";
import { eurosFromCents } from "./lib/money";
import { pathFor } from "./lib/routes";
import { supabase } from "./supabase";
import type { Charity } from "./types";

type Overview = {
  accountsCreated: number;
  pilotInterest: number;
  groups: number;
  approvedMembers: number;
  pendingMembers: number;
  allocationsCents: number;
  votesSubmitted: number;
  inviteOpened: number;
  groupJoins: number;
  inviteShares: number;
  groupRequests: number;
  contributionInterest: number;
  feedback: number;
  donatedCents: number;
  pendingCharities: number;
  contributionInterestAmounts: number[];
  groupsDetail: {
    id: string;
    name: string;
    member_limit: number;
    fundingLimitCents: number;
    inviteToken: string;
    approvedMembers: number;
    pendingMembers: number;
    allocatedCents: number;
    roundStatus: string | null;
    roundId: string | null;
  }[];
};

type PendingMember = {
  group_id: string;
  group_name: string;
  user_id: string;
  name: string;
  email: string;
  joined_at: string;
  round_id: string | null;
};

export function AdminPage({
  onNotice,
}: {
  onNotice: (message: string) => void;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [pending, setPending] = useState<PendingMember[]>([]);
  const [charities, setCharities] = useState<Charity[]>([]);
  const [preview, setPreview] = useState("");

  async function refresh() {
    if (!supabase) return;
    const [stats, members, directory] = await Promise.all([
      supabase.rpc("admin_overview"),
      supabase.rpc("admin_list_pending_members"),
      supabase.rpc("admin_list_charities"),
    ]);
    if (stats.error) onNotice(stats.error.message);
    else setOverview(stats.data as Overview);
    if (members.error) onNotice(members.error.message);
    else setPending((members.data || []) as PendingMember[]);
    if (directory.error) onNotice(directory.error.message);
    else setCharities((directory.data || []) as Charity[]);
  }

  useEffect(() => {
    void refresh();
  }, []);

  if (!overview) {
    return (
      <div className="page">
        <p>Loading administrator tools…</p>
      </div>
    );
  }

  return (
    <div className="page admin-page">
      <section className="intro">
        <p className="eyebrow">Pilot administration</p>
        <h1>Experiment dashboard</h1>
        <p>
          Observed behaviour and stated intentions for the invitation-only
          pilot. No payment processing lives here.
        </p>
      </section>

      <div className="stat-grid">
        {[
          ["Invite opens", overview.inviteOpened],
          ["Accounts", overview.accountsCreated],
          ["Group joins", overview.groupJoins],
          ["Approved members", overview.approvedMembers],
          ["Pending members", overview.pendingMembers],
          ["Founder allocations", eurosFromCents(overview.allocationsCents)],
          ["Vote ballots", overview.votesSubmitted],
          ["Invite shares", overview.inviteShares],
          ["Group requests", overview.groupRequests],
          ["Contribution interest", overview.contributionInterest],
          ["Feedback", overview.feedback],
          ["Completed donations", eurosFromCents(overview.donatedCents)],
        ].map(([label, value]) => (
          <div key={String(label)} className="stat">
            <strong>{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>

      {overview.contributionInterestAmounts?.length > 0 && (
        <p className="fine-print">
          Stated monthly interest amounts:{" "}
          {overview.contributionInterestAmounts
            .map((cents) => eurosFromCents(cents))
            .join(", ")}
          . These are intentions, not revenue.
        </p>
      )}

      <section className="panel">
        <h2>Create a pilot group</h2>
        <form
          className="stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!supabase) return;
            const fields = new FormData(event.currentTarget);
            const { data, error } = await supabase.rpc("admin_create_group", {
              group_name: String(fields.get("name")),
              group_description: String(fields.get("description") || ""),
              organiser_email: String(fields.get("email")),
              member_limit: Number(fields.get("limit")),
              funding_limit_cents: Math.round(
                Number(fields.get("funding")) * 100,
              ),
              voting_days: Number(fields.get("days")),
            });
            if (error) onNotice(error.message);
            else {
              onNotice(`Group created. Open /groups/${data}`);
              event.currentTarget.reset();
              void refresh();
            }
          }}
        >
          <label>
            Group name
            <input name="name" required maxLength={80} />
          </label>
          <label>
            Description
            <textarea name="description" rows={3} maxLength={500} />
          </label>
          <label>
            Organiser account email
            <input name="email" type="email" required />
          </label>
          <div className="form-row">
            <label>
              Member limit
              <input
                name="limit"
                type="number"
                min={2}
                max={200}
                defaultValue={15}
                required
              />
            </label>
            <label>
              Funding limit (€)
              <input
                name="funding"
                type="number"
                min={1}
                step="1"
                defaultValue={20}
                required
              />
            </label>
            <label>
              Voting days
              <input
                name="days"
                type="number"
                min={1}
                max={60}
                defaultValue={7}
                required
              />
            </label>
          </div>
          <button className="primary">Create group</button>
        </form>
      </section>

      <section className="panel">
        <h2>Pending participants</h2>
        {pending.length === 0 && <p>No pending joins.</p>}
        <ul className="member-list">
          {pending.map((member) => (
            <li key={`${member.group_id}-${member.user_id}`}>
              <div>
                <strong>{member.name}</strong>
                <span>
                  {member.email} · {member.group_name}
                </span>
              </div>
              <div className="button-row">
                <button
                  className="secondary"
                  onClick={async () => {
                    if (!supabase) return;
                    const { error } = await supabase.rpc(
                      "admin_approve_member",
                      {
                        gid: member.group_id,
                        member_id: member.user_id,
                      },
                    );
                    if (error) onNotice(error.message);
                    else {
                      onNotice("Participant approved.");
                      void refresh();
                    }
                  }}
                >
                  Approve
                </button>
                {member.round_id && (
                  <button
                    className="primary"
                    onClick={async () => {
                      if (!supabase) return;
                      const approve = await supabase.rpc(
                        "admin_approve_member",
                        {
                          gid: member.group_id,
                          member_id: member.user_id,
                        },
                      );
                      if (approve.error) {
                        onNotice(approve.error.message);
                        return;
                      }
                      const { error } = await supabase.rpc(
                        "admin_allocate_contribution",
                        {
                          rid: member.round_id,
                          member_id: member.user_id,
                          amount_cents: 100,
                        },
                      );
                      if (error) onNotice(error.message);
                      else {
                        onNotice("Approved and allocated €1 founder funding.");
                        void refresh();
                      }
                    }}
                  >
                    Approve + €1
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Groups</h2>
        {overview.groupsDetail.map((group) => (
          <article key={group.id} className="admin-group">
            <div>
              <h3>{group.name}</h3>
              <p className="meta">
                {group.approvedMembers} approved · {group.pendingMembers}{" "}
                pending · {eurosFromCents(group.allocatedCents)} /{" "}
                {eurosFromCents(group.fundingLimitCents)} allocated
                {group.roundStatus ? ` · round ${group.roundStatus}` : ""}
              </p>
              <p className="fine-print break-all">
                {window.location.origin}
                {pathFor({ name: "invite", token: group.inviteToken })}
              </p>
            </div>
            <div className="button-row wrap">
              {group.roundId && group.roundStatus === "open" && (
                <button
                  className="secondary"
                  onClick={async () => {
                    if (!supabase) return;
                    const email = prompt(
                      "Allocate €1 to which approved member email?",
                    );
                    if (!email) return;
                    const members = await supabase.rpc("list_group_members", {
                      gid: group.id,
                    });
                    const match = (members.data || []).find(
                      (row: { email: string; status: string }) =>
                        row.email === email.toLowerCase() &&
                        row.status === "approved",
                    );
                    if (!match) {
                      onNotice("Approved member not found.");
                      return;
                    }
                    const { error } = await supabase.rpc(
                      "admin_allocate_contribution",
                      {
                        rid: group.roundId,
                        member_id: match.user_id,
                        amount_cents: 100,
                      },
                    );
                    if (error) onNotice(error.message);
                    else {
                      onNotice("€1 founder allocation added.");
                      void refresh();
                    }
                  }}
                >
                  Allocate €1
                </button>
              )}
              {group.roundId && group.roundStatus === "open" && (
                <button
                  className="secondary"
                  onClick={async () => {
                    if (!supabase) return;
                    const { error } = await supabase.rpc("admin_close_voting", {
                      rid: group.roundId,
                    });
                    if (error) onNotice(error.message);
                    else {
                      onNotice("Voting closed.");
                      void refresh();
                    }
                  }}
                >
                  Close voting
                </button>
              )}
              {group.roundId &&
                (group.roundStatus === "voting_closed" ||
                  group.roundStatus === "awaiting_review") && (
                  <>
                    <button
                      className="secondary"
                      onClick={async () => {
                        if (!supabase) return;
                        const { data, error } = await supabase.rpc(
                          "admin_preview_results",
                          { rid: group.roundId },
                        );
                        if (error) onNotice(error.message);
                        else setPreview(JSON.stringify(data, null, 2));
                      }}
                    >
                      Preview results
                    </button>
                    <button
                      className="primary"
                      onClick={async () => {
                        if (!supabase) return;
                        const { data, error } = await supabase.rpc(
                          "admin_finalize_round",
                          { rid: group.roundId },
                        );
                        if (error) onNotice(error.message);
                        else {
                          setPreview(JSON.stringify(data, null, 2));
                          onNotice("Results confirmed.");
                          void refresh();
                        }
                      }}
                    >
                      Confirm results
                    </button>
                  </>
                )}
              {group.roundId && group.roundStatus === "awaiting_donation" && (
                <button
                  className="primary"
                  onClick={async () => {
                    if (!supabase) return;
                    const amount = prompt("Donated amount in euro?", "15");
                    const evidence = prompt(
                      "Evidence / notes for completed donations?",
                      "Donated via charity websites on this date.",
                    );
                    if (!amount || !evidence) return;
                    const { error } = await supabase.rpc(
                      "admin_record_donation",
                      {
                        rid: group.roundId,
                        amount_cents: Math.round(Number(amount) * 100),
                        evidence,
                      },
                    );
                    if (error) onNotice(error.message);
                    else {
                      onNotice("Donation evidence recorded.");
                      void refresh();
                    }
                  }}
                >
                  Record donation
                </button>
              )}
              {group.roundStatus === "completed" && (
                <button
                  className="secondary"
                  onClick={async () => {
                    if (!supabase) return;
                    const days = Number(
                      prompt("Days for the next voting round?", "7") || 7,
                    );
                    const { error } = await supabase.rpc("admin_create_round", {
                      gid: group.id,
                      voting_days: days,
                    });
                    if (error) onNotice(error.message);
                    else {
                      onNotice(
                        "New round opened. No automatic founder funding was added.",
                      );
                      void refresh();
                    }
                  }}
                >
                  Start next round
                </button>
              )}
            </div>
          </article>
        ))}
      </section>

      {preview && (
        <section className="panel">
          <h2>Results preview</h2>
          <pre className="code-block">{preview}</pre>
        </section>
      )}

      <section className="panel">
        <h2>Charity directory</h2>
        <p>{overview.pendingCharities} awaiting review.</p>
        <ul className="member-list">
          {charities.map((charity) => (
            <li key={charity.id}>
              <div>
                <strong>{charity.name}</strong>
                <span>
                  {charity.category} · {charity.status} · RCN{" "}
                  {charity.registered_number}
                </span>
              </div>
              <div className="button-row">
                {charity.status !== "active" && (
                  <button
                    className="secondary"
                    onClick={async () => {
                      if (!supabase) return;
                      const { error } = await supabase.rpc(
                        "admin_set_charity_status",
                        { charity_id: charity.id, next_status: "active" },
                      );
                      if (error) onNotice(error.message);
                      else void refresh();
                    }}
                  >
                    Activate
                  </button>
                )}
                {charity.status !== "inactive" && (
                  <button
                    className="secondary"
                    onClick={async () => {
                      if (!supabase) return;
                      const { error } = await supabase.rpc(
                        "admin_set_charity_status",
                        { charity_id: charity.id, next_status: "inactive" },
                      );
                      if (error) onNotice(error.message);
                      else void refresh();
                    }}
                  >
                    Deactivate
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <form
          className="stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!supabase) return;
            const fields = new FormData(event.currentTarget);
            const { error } = await supabase.rpc("admin_upsert_charity", {
              charity_name: String(fields.get("name")),
              charity_description: String(fields.get("description")),
              charity_category: String(fields.get("category")),
              charity_website: String(fields.get("website")),
              charity_number: String(fields.get("number")),
              charity_status: "active",
            });
            if (error) onNotice(error.message);
            else {
              onNotice("Charity added.");
              event.currentTarget.reset();
              void refresh();
            }
          }}
        >
          <h3>Add charity</h3>
          <label>
            Name
            <input name="name" required />
          </label>
          <label>
            Category
            <input name="category" required />
          </label>
          <label>
            Description
            <textarea name="description" required rows={3} />
          </label>
          <label>
            Website
            <input name="website" type="url" required />
          </label>
          <label>
            Registered number
            <input name="number" required />
          </label>
          <button className="secondary">Add to directory</button>
        </form>
      </section>
    </div>
  );
}
