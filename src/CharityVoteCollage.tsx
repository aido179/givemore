import { charityTileVisual } from "./lib/charityVisual";
import type { Charity } from "./types";

export type VoteTallyRow = {
  charityId: string;
  name: string;
  category: string;
  logoUrl: string | null;
  votes: number;
};

export function CharityVoteCollage({
  charities,
  selected,
  maxVotes,
  voteTally,
  disabled,
  onToggle,
}: {
  charities: Charity[];
  selected: string[];
  maxVotes: number;
  voteTally?: VoteTallyRow[];
  disabled?: boolean;
  onToggle: (charityId: string) => void;
}) {
  const tallyById = new Map(
    (voteTally || []).map((row) => [row.charityId, row.votes]),
  );

  return (
    <div className="vote-collage" role="list">
      {charities.map((charity, index) => {
        const active = selected.includes(charity.id);
        const visual = charityTileVisual(charity, index);
        const votes = tallyById.get(charity.id) ?? 0;
        const atLimit = !active && selected.length >= maxVotes;
        return (
          <button
            key={charity.id}
            type="button"
            role="listitem"
            className={
              "vote-tile " +
              visual.kind +
              (active ? " selected" : "") +
              (atLimit ? " dimmed" : "")
            }
            aria-pressed={active}
            disabled={disabled || (atLimit && !active)}
            onClick={() => onToggle(charity.id)}
          >
            <img src={visual.src} alt="" loading="lazy" />
            <span className="vote-tile-shade" aria-hidden="true" />
            <span className="vote-tile-meta">
              <strong>{charity.name}</strong>
              <span>
                {votes} vote{votes === 1 ? "" : "s"}
                {active ? " · yours" : ""}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
