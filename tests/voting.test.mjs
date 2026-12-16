import { test } from "node:test";
import assert from "node:assert/strict";
import { splitFund } from "../src/lib/money.ts";
import { resolveWinners, remainingLabel } from "../src/lib/voting.ts";

test("splitFund assigns every cent across winners", () => {
  assert.deepEqual(splitFund(100, 3), [34, 33, 33]);
  assert.deepEqual(splitFund(15, 2), [8, 7]);
  assert.deepEqual(splitFund(0, 3), [0, 0, 0]);
  assert.deepEqual(splitFund(100, 0), []);
});

test("resolveWinners shares the fund and breaks threshold ties stably", () => {
  const ranked = [
    { charityId: "a", name: "Alpha", votes: 5 },
    { charityId: "b", name: "Bravo", votes: 3 },
    { charityId: "c", name: "Charlie", votes: 3 },
    { charityId: "d", name: "Delta", votes: 3 },
    { charityId: "e", name: "Echo", votes: 1 },
  ];
  const first = resolveWinners(ranked, 3, 100, "round-1");
  const second = resolveWinners(ranked, 3, 100, "round-1");
  assert.equal(first.length, 3);
  assert.equal(first[0].charityId, "a");
  assert.equal(
    first.reduce((sum, winner) => sum + winner.allocationCents, 0),
    100,
  );
  assert.deepEqual(first, second);
});

test("resolveWinners uses all voted charities when fewer than the winner count", () => {
  const winners = resolveWinners(
    [
      { charityId: "a", name: "Alpha", votes: 2 },
      { charityId: "b", name: "Bravo", votes: 1 },
    ],
    3,
    99,
    "seed",
  );
  assert.equal(winners.length, 2);
  assert.deepEqual(
    winners.map((winner) => winner.allocationCents),
    [50, 49],
  );
});

test("remainingLabel describes time left before voting closes", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  assert.match(
    remainingLabel(new Date(now + 4 * 86_400_000).toISOString(), now),
    /4 days/,
  );
  assert.equal(
    remainingLabel(new Date(now - 1000).toISOString(), now),
    "Voting has closed",
  );
});
