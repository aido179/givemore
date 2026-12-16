export type RankedCharity = {
  charityId: string;
  name: string;
  votes: number;
};

export type Winner = RankedCharity & { allocationCents: number };

/**
 * Rank charities and pick up to `winnerCount` winners.
 * Ties at the cut-off are broken with a stable seed so the same round
 * always resolves the same way once finalised.
 */
export function resolveWinners(
  ranked: RankedCharity[],
  winnerCount: number,
  fundCents: number,
  seed: string,
): Winner[] {
  if (!ranked.length || winnerCount <= 0) return [];
  const ordered = [...ranked].sort(
    (a, b) => b.votes - a.votes || a.name.localeCompare(b.name),
  );
  let selected: RankedCharity[];
  if (ordered.length <= winnerCount) {
    selected = ordered;
  } else {
    const threshold = ordered[winnerCount - 1].votes;
    const locked = ordered.filter((item) => item.votes > threshold);
    const tied = ordered.filter((item) => item.votes === threshold);
    selected = [...locked];
    const remaining = [...tied];
    while (selected.length < winnerCount && remaining.length) {
      const pickIndex =
        Math.abs(
          hashString(
            `${seed}:${selected.length}:${remaining.map((r) => r.charityId).join(",")}`,
          ),
        ) % remaining.length;
      selected.push(remaining[pickIndex]);
      remaining.splice(pickIndex, 1);
    }
  }
  const share = Math.floor(fundCents / selected.length);
  const remainder = fundCents - share * selected.length;
  return selected.map((item, index) => ({
    ...item,
    allocationCents: share + (index < remainder ? 1 : 0),
  }));
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return hash;
}

export function remainingLabel(
  closesAt: string | Date,
  now = Date.now(),
): string {
  const close = new Date(closesAt).getTime();
  const diff = close - now;
  if (diff <= 0) return "Voting has closed";
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  if (days > 1) return `Voting closes in ${days} days`;
  if (days === 1) return "Voting closes in 1 day";
  if (hours >= 1)
    return `Voting closes in ${hours} hour${hours === 1 ? "" : "s"}`;
  const minutes = Math.max(1, Math.floor(diff / 60_000));
  return `Voting closes in ${minutes} minute${minutes === 1 ? "" : "s"}`;
}
