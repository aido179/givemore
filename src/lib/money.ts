export function eurosFromCents(cents: number): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
  }).format((cents || 0) / 100);
}

export function centsFromEuroInput(value: string): number | null {
  const trimmed = value.trim().replace(",", ".");
  if (!trimmed) return null;
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
}

/** Split a fund across winners so every cent is assigned. */
export function splitFund(fundCents: number, winnerCount: number): number[] {
  if (winnerCount <= 0) return [];
  const share = Math.floor(fundCents / winnerCount);
  const remainder = fundCents - share * winnerCount;
  return Array.from(
    { length: winnerCount },
    (_, index) => share + (index < remainder ? 1 : 0),
  );
}
