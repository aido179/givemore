import { useEffect, useState } from "react";
import { eurosFromCents } from "./lib/money";
import { navigate } from "./lib/routes";
import { FeedbackPrompt } from "./FeedbackPrompt";
import { supabase } from "./supabase";

type HistoryPayload = {
  totalDonatedCents: number;
  completedRounds: number;
  charitiesSupported: number;
  rounds: {
    id: string;
    status: string;
    starts_at: string;
    voting_closes_at: string;
    finalized_at: string | null;
    donation_completed_at: string | null;
    donation_amount_cents: number | null;
    donation_evidence: string | null;
    fund_cents: number;
    voters: number;
    results: {
      winners?: {
        charityId: string;
        name: string;
        votes: number;
        allocationCents: number;
      }[];
    } | null;
  }[];
};

export function HistoryPage({
  groupId,
  onNotice,
}: {
  groupId: string;
  onNotice: (message: string) => void;
}) {
  const [history, setHistory] = useState<HistoryPayload | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.rpc("group_history", { gid: groupId }).then(({ data, error }) => {
      if (error) onNotice(error.message);
      else setHistory(data as HistoryPayload);
    });
  }, [groupId]);

  if (!history) {
    return (
      <div className="page">
        <p>Loading impact…</p>
      </div>
    );
  }

  const latestCompleted = history.rounds.find(
    (round) => round.status === "completed",
  );

  return (
    <div className="page">
      <button
        className="text-link"
        onClick={() => navigate({ name: "group", id: groupId })}
      >
        Back to group
      </button>
      <section className="intro">
        <p className="eyebrow">Group impact</p>
        <h1>What you’ve done together</h1>
      </section>
      <div className="impact-strip">
        <div>
          <strong>{eurosFromCents(history.totalDonatedCents)}</strong>
          <span>donated to date</span>
        </div>
        <div>
          <strong>{history.completedRounds}</strong>
          <span>completed rounds</span>
        </div>
        <div>
          <strong>{history.charitiesSupported}</strong>
          <span>charities supported</span>
        </div>
      </div>
      {latestCompleted && (
        <FeedbackPrompt
          groupId={groupId}
          roundId={latestCompleted.id}
          onNotice={onNotice}
        />
      )}
      <div className="round-list">
        {history.rounds.map((round) => (
          <article key={round.id} className="panel">
            <h2>
              {new Date(round.starts_at).toLocaleDateString("en-IE", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </h2>
            <p className="meta">
              {eurosFromCents(round.fund_cents)} fund · {round.voters} voter
              {round.voters === 1 ? "" : "s"} ·{" "}
              {round.status.replaceAll("_", " ")}
            </p>
            {round.results?.winners?.length ? (
              <ul className="winner-list">
                {round.results.winners.map((winner) => (
                  <li key={winner.charityId}>
                    <strong>{winner.name}</strong>
                    <span>
                      {eurosFromCents(winner.allocationCents)} allocated ·{" "}
                      {winner.votes} votes
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No confirmed winners yet.</p>
            )}
            {round.status === "completed" ? (
              <p className="fine-print">
                Donation completed
                {round.donation_amount_cents != null
                  ? ` for ${eurosFromCents(round.donation_amount_cents)}`
                  : ""}
                {round.donation_evidence ? `. ${round.donation_evidence}` : "."}
              </p>
            ) : round.status === "awaiting_donation" ? (
              <p className="fine-print">
                Allocations are confirmed. External donations have not been
                recorded yet.
              </p>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
