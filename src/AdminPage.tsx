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
    allocatedCents: number;
    roundStatus: string | null;
    roundId: string | null;
  }[];
};

type GroupMember = {
  group_id: string;
  group_name: string;
  user_id: string;
  name: string;
  email: string;
  role: string;
  joined_at: string;
  balance_cents: number;
  round_id: string | null;
};

export function AdminPage({
  onNotice,
}: {
  onNotice: (message: string) => void;
}) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [charities, setCharities] = useState<Charity[]>([]);
  const [preview, setPreview] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [balanceEmail, setBalanceEmail] = useState("");
  const [balanceEuro, setBalanceEuro] = useState("1.00");
  const [lookedUp, setLookedUp] = useState<{
    user_id: string;
    name: string;
    email: string;
    balance_cents: number;
  } | null>(null);

  async function refresh() {
    if (!supabase) return;
    setLoading(true);
    setLoadError("");
    const [stats, memberRows, directory] = await Promise.all([
      supabase.rpc("admin_overview"),
      supabase.rpc("admin_list_members"),
      supabase.rpc("admin_list_charities"),
    ]);
    if (stats.error) {
      setLoadError(stats.error.message);
      onNotice(stats.error.message);
      setOverview(null);
    } else setOverview(stats.data as Overview);
    if (memberRows.error) onNotice(memberRows.error.message);
    else setMembers((memberRows.data || []) as GroupMember[]);
    if (directory.error) onNotice(directory.error.message);
    else setCharities((directory.data || []) as Charity[]);
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  if (loading && !overview) {
    return (
      <div className="page">
        <p>Loading administrator tools…</p>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="page">
        <p className="notice" role="status">
          {loadError || "Could not load administrator tools."}
        </p>
        <button className="secondary" onClick={() => void refresh()}>
          Try again
        </button>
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
          pilot. No payment processing lives here — user balances are
          admin-managed only.
        </p>
      </section>

      <div className="stat-grid">
        {[
          ["Invite opens", overview.inviteOpened],
          ["Accounts", overview.accountsCreated],
          ["Group joins", overview.groupJoins],
          ["Members", overview.approvedMembers],
          ["Round allocations", eurosFromCents(overview.allocationsCents)],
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
        <h2>User balances</h2>
        <p className="meta">
          Set or credit a member’s available balance. Allocating into a round
          spends from that balance.
        </p>
        <form
          className="stack-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!supabase) return;
            const { data, error } = await supabase.rpc(
              "admin_lookup_user_by_email",
              { user_email: balanceEmail },
            );
            if (error) {
              onNotice(error.message);
              setLookedUp(null);
              return;
            }
            const row = (Array.isArray(data) ? data[0] : data) as {
              user_id: string;
              name: string;
              email: string;
              balance_cents: number;
            } | null;
            if (!row) {
              onNotice("No user found for that email.");
              setLookedUp(null);
              return;
            }
            setLookedUp(row);
            setBalanceEuro((row.balance_cents / 100).toFixed(2));
          }}
        >
          <label>
            Member email
            <input
              type="email"
              value={balanceEmail}
              onChange={(event) => setBalanceEmail(event.target.value)}
              required
              placeholder="member@example.com"
            />
          </label>
          <button className="secondary" type="submit">
            Look up
          </button>
        </form>
        {lookedUp && (
          <div className="stack-form" style={{ marginTop: 16 }}>
            <p>
              <strong>{lookedUp.name}</strong> · {lookedUp.email}
              <br />
              Current balance: {eurosFromCents(lookedUp.balance_cents)}
            </p>
            <label>
              Amount (euro)
              <input
                type="number"
                min="0"
                step="0.01"
                value={balanceEuro}
                onChange={(event) => setBalanceEuro(event.target.value)}
              />
            </label>
            <div className="button-row wrap">
              <button
                className="primary"
                type="button"
                onClick={async () => {
                  if (!supabase || !lookedUp) return;
                  const cents = Math.round(Number(balanceEuro) * 100);
                  if (!Number.isFinite(cents) || cents < 0) {
                    onNotice("Enter a valid balance.");
                    return;
                  }
                  const { data, error } = await supabase.rpc(
                    "admin_set_user_balance",
                    {
                      member_id: lookedUp.user_id,
                      new_balance_cents: cents,
                      note: "Admin set balance",
                    },
                  );
                  if (error) onNotice(error.message);
                  else {
                    onNotice(`Balance set to ${eurosFromCents(cents)}.`);
                    setLookedUp({
                      ...lookedUp,
                      balance_cents: Number(data ?? cents),
                    });
                  }
                }}
              >
                Set balance
              </button>
              <button
                className="secondary"
                type="button"
                onClick={async () => {
                  if (!supabase || !lookedUp) return;
                  const cents = Math.round(Number(balanceEuro) * 100);
                  if (!Number.isFinite(cents) || cents <= 0) {
                    onNotice("Enter a credit amount greater than zero.");
                    return;
                  }
                  const { data, error } = await supabase.rpc(
                    "admin_credit_user_balance",
                    {
                      member_id: lookedUp.user_id,
                      amount_cents: cents,
                      note: "Admin credited balance",
                    },
                  );
                  if (error) onNotice(error.message);
                  else {
                    onNotice(`Credited ${eurosFromCents(cents)}.`);
                    setLookedUp({
                      ...lookedUp,
                      balance_cents: Number(
                        data ?? lookedUp.balance_cents + cents,
                      ),
                    });
                  }
                }}
              >
                Credit amount
              </button>
            </div>
          </div>
        )}
      </section>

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
        <h2>Participants</h2>
        <p className="meta">
          Invite joins are immediate. Groups are limited by participant count;
          remove someone only if you need to free a place.
        </p>
        {members.length === 0 && <p>No participants yet.</p>}
        <ul className="member-list">
          {members.map((member) => (
            <li key={`${member.group_id}-${member.user_id}`}>
              <div>
                <strong>{member.name}</strong>
                <span>
                  {member.email} · {member.group_name} · {member.role} ·{" "}
                  {eurosFromCents(member.balance_cents)}
                </span>
              </div>
              <div className="button-row">
                {member.round_id && member.role === "member" && (
                  <button
                    className="secondary"
                    onClick={async () => {
                      if (!supabase || !member.round_id) return;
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
                        onNotice(
                          "Moved €1 from their balance into this round.",
                        );
                        void refresh();
                      }
                    }}
                  >
                    Allocate €1
                  </button>
                )}
                {member.role === "member" && (
                  <button
                    className="secondary"
                    onClick={async () => {
                      if (!supabase) return;
                      if (
                        !confirm(
                          `Remove ${member.name} from ${member.group_name}?`,
                        )
                      ) {
                        return;
                      }
                      const { error } = await supabase.rpc(
                        "admin_remove_member",
                        {
                          gid: member.group_id,
                          member_id: member.user_id,
                        },
                      );
                      if (error) onNotice(error.message);
                      else {
                        onNotice("Participant removed.");
                        void refresh();
                      }
                    }}
                  >
                    Remove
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
                {group.approvedMembers} / {group.member_limit} members ·{" "}
                {eurosFromCents(group.allocatedCents)} /{" "}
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
                      "Move €1 from which member’s balance into this round?",
                    );
                    if (!email) return;
                    const listed = await supabase.rpc("list_group_members", {
                      gid: group.id,
                    });
                    const match = (listed.data || []).find(
                      (row: { email: string; status: string; user_id: string }) =>
                        row.email === email.toLowerCase() &&
                        row.status === "approved",
                    );
                    if (!match) {
                      onNotice("Member not found.");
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
                      onNotice("€1 moved from their balance into this round.");
                      void refresh();
                    }
                  }}
                >
                  Allocate €1 from balance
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
                        "New round opened. Members can share from their balances when ready.",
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
