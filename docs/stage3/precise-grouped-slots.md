# Precise: grouped slots before the relaxed edges (measured)

2026-12-27, branch `perf/precise-grouped-slots`, base `b37b146` (v3.6.1). Fast is unchanged. Proof: `docs/proofs/count-model.md` section 17.

Precise now tries the grouped slot model of Fast (`groupedSlots.ts`, `docs/stage3/fast-grouped-slots.md`) as the first text of a node. Slots with the
same candidates share flow columns, about 5,800 to 1,100 columns on a large gun. The certificate rules do not change: strict tolerances, presolve off,
the readback check, a second solve with another seed, and the exact validator.

## What the grouped text may decide

It may split a node, or settle it on an optimum whose bound closes the node. Everything else goes on to the relaxed-edge and integer texts, which are
solved as in v3.6.1:

- **Infeasible.** The first version accepted it and the reference ratchet failed: ledger case `F04-near-cap-min-ergonomics-gap-2e-20` came back
  `certified_infeasible`, and it has a build. HiGHS calls its grouped text Infeasible under two seeds. "No build exists" now rests on the ungrouped
  texts only.
- **A bound that is too loose.** With parts priced 100 and 1e9 at a tolerance of 1e-9, both grouped solves agreed on a bound 1.26e-9 above the build. The
  ungrouped text proves 4e-11.
- **A disagreement, a withheld proof, or a build the validator rejects.** A rejected grouped build never becomes a cut.

A build or a point the grouped text found counts against the later texts. If they agree on Infeasible, or on a bound below that build, the
certificate is withheld.

MOA floor queries stay ungrouped because they stop at their first build. Payoff-table endpoints stayed ungrouped until 2026-12-27, because another tied build
changed the Sweet Spot answer. Two of the three now settle their ties, and all three group (`sweet-spot.md`, "Ties at the endpoints").

## Correctness checks

- **Random worlds against the exhaustive oracle** (`reference/harness/preciseGroupedSlots.differential.test.ts`, 6,000 draws, 4,273 in scope, 1,627 of
  them empty): no wrong proof, no wrong bound, no proof lost, 11 gained. The grouped text was tried on 2,034 and settled at least one node on 1,436.
- **Seeds** (earlier version, same texts): 8 guns, 5 weightings including the 1e-4 weights of Explore, the second weight node, 8 seeds each, at Precise's
  tolerances. HiGHS returned a wrong optimum in 0 of 320 grouped and 0 of 319 ungrouped solves. Fast sees wrong optima at such weights with its looser
  tolerances.

## Measurements

Pinned snapshot `219443b4...`, bench request (e 1, r 1, p 0.1; flea; trader level 4), Precise, 60 s limit, Node. Before is the same code with grouping off.
Each request runs once in each form, in alternating order. Seconds are sums.

All 172 guns, no solve pool, 7 processes:

| request | before | after | ratio |
| --- | ---: | ---: | ---: |
| TrueErgo | 405 | 182 | 2.2 |
| Prevent Overswing | 265 | 131 | 2.0 |
| TrueErgo, price and ergonomics limits | 345 | 188 | 1.8 |
| Sweet Spot TrueErgo, final solve | 938 | 565 | 1.7 |
| Sweet Spot, final solve | 116 | 61 | 1.9 |
| plain | 56 | 25 | 2.2 |
| plain, price and ergonomics limits | 54 | 31 | 1.8 |
| plain, MOA limit | 41 | 20 | 2.1 |
| plain, weights 98/1/1 | 48 | 26 | 1.8 |
| plain, weights 1/98/1 | 26 | 13 | 2.0 |
| plain, tolerance 1e-5 stated | 41 | 16 | 2.5 |

1,888 pairs (2 guns have no Sweet Spot), 2,335 to 1,258 s in total. All 1,743 scores are equal. No proof was lost and one was gained (Model 1, Sweet Spot
TrueErgo). 49 pairs return another build with the same score.

With the pool of 3 that browsers use, 42 guns (the 23 above 3,000 candidate edges and every eighth other), 2 processes:

| request | before | after | slowest gun |
| --- | ---: | ---: | --- |
| TrueErgo | 156 | 65 | 18.0 -> 9.0 |
| Sweet Spot TrueErgo, final solve | 293 | 144 | 60.1 (limit) -> 27.3 |
| Sweet Spot, final solve | 29 | 14 | 5.6 -> 1.3 |
| plain | 9 | 3 | 0.8 -> 0.3 |

Whole Explore curves against v3.6.1, no pool, 16 guns, all three axes: 78 curves, 595 to 405 s, all 421 points and every step outcome equal, no curve
slower.

## What gets slower

- **Some short requests.** Repeated five times, the worst are M16A1 at Explore's price weights (1.14 to 1.89 s) and AK-74M at its recoil weights
  (0.87 to 1.32 s). Others lose up to 0.15 s.
- **Requests with no build.** They pay for one grouped solve that decides nothing: 145 of them took 5.7 s before and 8.2 s after.
- **TrueErgo at Explore's ergonomics weights on the largest guns.** One heavy weight node takes most of the time, and which seed closes it is luck. Of 23
  guns two gained a certificate within 60 s and one lost it (AK-103). Over five seeds AK-103 has the same median in both forms.

Times vary between runs on this machine, so read the ratios as approximate.

## Tests

- `frontend/tests/physical/solvePrecise.groupedSlots.test.ts`: which requests group; a false Infeasible, a rejected build and a second opinion that
  stops; ungrouped texts that lie against a build the grouped text found; the two texts differ only in assignment rows and columns.
- `frontend/reference/harness/preciseGroupedSlots.differential.test.ts`: the oracle comparison. `PRECISE_WORLDS` and `PRECISE_WORLDS_SEED` size and shift it.
