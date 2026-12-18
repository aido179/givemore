import { useEffect, useState } from "react";
import { eurosFromCents } from "./lib/money";
import { navigate } from "./lib/routes";
import { remainingLabel } from "./lib/voting";
import { supabase } from "./supabase";
import type { GroupSummary } from "./types";

export function HomePage({
  name,
  balanceCents = 0,
}: {
  name: string;
  balanceCents?: number;
}) {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    supabase.rpc("my_groups").then(({ data, error: loadError }) => {
      if (cancelled) return;
      if (loadError) setError(loadError.message);
      else setGroups((data || []) as GroupSummary[]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="page">
      <section className="intro">
        <p className="eyebrow">Your groups</p>
        <h1>Welcome, {name}.</h1>
        <p>
          Collective charitable giving starts with a group. Open a group to
          share from your balance, choose charities, and follow the round.
        </p>
        <p className="notice">
          Available balance: <strong>{eurosFromCents(balanceCents)}</strong>
        </p>
      </section>
      {error && (
        <p className="notice" role="status">
          {error}
        </p>
      )}
      {!error && groups.length === 0 && (
        <section className="panel">
          <h2>No groups yet</h2>
          <p>
            Open an invitation link from WhatsApp, or register interest if you
            don’t have one yet.
          </p>
          <div className="button-row">
            <button
              className="secondary"
              onClick={() => navigate({ name: "interest" })}
            >
              Register interest
            </button>
            <button
              className="secondary"
              onClick={() => navigate({ name: "request-group" })}
            >
              Request a new group
            </button>
          </div>
        </section>
      )}
      <div className="group-list">
        {groups.map((group) => (
          <button
            key={group.id}
            className="group-card"
            onClick={() => navigate({ name: "group", id: group.id })}
          >
            <div>
              <h2>{group.name}</h2>
              <p>{eurosFromCents(group.fund_cents)} raised together</p>
              <p className="meta">
                {group.member_count} member{group.member_count === 1 ? "" : "s"}
                {group.voting_closes_at
                  ? ` · ${remainingLabel(group.voting_closes_at)}`
                  : ""}
              </p>
            </div>
          </button>
        ))}
      </div>
      {groups.length > 0 && (
        <button
          className="secondary"
          onClick={() => navigate({ name: "request-group" })}
        >
          Request another group
        </button>
      )}
    </div>
  );
}
