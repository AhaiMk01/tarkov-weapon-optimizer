# A tight form of the grouped text (measured)

2026-12-28, branch `perf/tighten-conflicts-and-eq-subst`, base `2d27904`. Proof: `docs/proofs/count-model.md` section 22.

Precise and Fast now solve a tighter form of the grouped text (`precise-grouped-slots.md`, `fast-grouped-slots.md`). It has the same integer points and
the same optimum. The certificate rules do not change. Statuses, certificates and scores were equal in all 3,096 compared requests.

## What changed

- **Merged conflict rows** (`exclusions.ts`). Two parts that only fit the same slot can never be installed together, and neither can their children. The old
  conflict rows did not use this. A conflict between a handguard and each of 30 foregrips of one slot was up to 30 rows, now it is one. Pairs that the slots
  already forbid get no row. The analysis runs once per part graph: median 0.8 ms, at most 7.4 ms over 172 guns.
- **No flow column where the counts already say it** (`groupedSlots.ts`). A flow column with only one slot group is equal to a sum of part counts by one
  equality row. The sum takes its place, and the column and the row go. The flow is rebuilt from the rounded integer counts, so it is exact.

Every new coefficient is a small positive integer, so it is exact: no rounding, and nothing small enough for HiGHS to drop. Almost all are 1. The exception is a part
with at most one copy that closes a slot it fits itself. Its count and its presence are the same column there, so the two terms merge into `1 + bound`, at least 2,
where `bound` is the most parts the slot can hold. No padded row changes.

## Where it runs

Precise tries four texts in this order: tight grouped, plain grouped, relaxed edges, integer. The last three are the old sequence, byte for byte (checked
on 172 guns: 688 plain grouped and 2,752 ungrouped texts). The tight text may only settle or split a node on an optimum. An Infeasible verdict from it proves nothing.
So a node it does not settle gets the solves it got before, less the time already spent. Fast solves the tight text in place of the plain one and falls back to
the integer model as before.

The first version replaced the plain text. It lost one certificate (a very wide price range, `evidence.filtering.test.ts`), so the plain text stayed as a second stage.
Merged rows in the ungrouped texts lost two (MCX and Mk 47 at a tolerance of 1e-9), so those texts stayed as they were.

## Tried and dropped

These columns are also defined by one equality each. Leaving them out is exact on paper and wrong in floating point.

| column | result |
| --- | --- |
| `total_obj` | HiGHS returned a wrong optimum with two agreeing seeds (Sweet Spot with a price range of 1e8, error 4.5e-8) |
| `ergo_axis`, `rec_axis` | about 9 of 172 guns got a **false certified optimum** at the recoil payoff weights (M1A: 69980.699, true 69980.926), about 30 lost the certificate |
| `raw_ergo`, `capped_ergo`, `gear_ergo`, `eff_ergo` | no difference in 516 checks, and no gain in time |

The unit tests and the reference suite passed with the `ergo_axis` version. Only the comparison over all guns with uneven weights found it. A later change to the
objective columns needs that comparison.

## Measurements

Pinned snapshot `219443b4...`, bench request (e 1, r 1, p 0.1; flea; trader level 4), Node, no solve pool, one request at a time, before and after alternating.
Milliseconds, with compatibility map and part graph included. Each gun counts with its median over the rounds (plain 5, TrueErgo 3).

| request | guns | before: median / p90 / max | after: median / p90 / max | sum, after / before |
| --- | ---: | ---: | ---: | ---: |
| plain (Precise) | 172 | 42 / 141 / 1196 | 37 / 127 / 273 | 0.72 |
| plain, over 3,000 edges | 23 | 174 / 394 / 728 | 135 / 215 / 273 | 0.65 |
| TrueErgo (Auto) | 172 | 127 / 766 / 1841 | 122 / 551 / 1107 | 0.79 |
| TrueErgo, over 3,000 edges (Fast) | 23 | 640 / 1095 / 1328 | 433 / 747 / 988 | 0.71 |
| Explore curve, 20 steps, price ignored | 41 | 1504 / 11046 / 18320 | 1440 / 9265 / 16007 | 0.92 |

Explore is one run per gun, with three guns at a time.

The slowest guns:

| gun | plain | TrueErgo |
| --- | ---: | ---: |
| SR-25 | 1196 -> 126 | 1841 -> 411 |
| SR-25 (second entry) | 266 -> 126 | 1537 -> 565 |
| M4A1 | 728 -> 273 | 889 -> 988 |
| M16A2 | 478 -> 223 | 838 -> 428 |
| M16A1 | 394 -> 215 | 861 -> 474 |
| ADAR 2-15 | 378 -> 205 | 1178 -> 612 |
| TX-15 DML | 377 -> 173 | 1095 -> 655 |
| Model 1 | 315 -> 192 | 1328 -> 911 |

**Some requests get slower.** HiGHS takes another path on another text.

- Plain: 13 of 172 guns by more than 5% and 5 ms, at most 77 ms (SA58, 66 -> 143).
- TrueErgo: 15 of 172, at most 217 ms (Saiga-12K FA RL, 889 -> 1107). M4A1 is one of them.
- Explore: 7 of 41 curves by more than 10%, 17 are faster by more than 10%. The largest losses are AK-101 (10.8 -> 13.8 s) and AKS-74N (11.4 -> 13.9 s). Expect a small gain there, not a rule.

Sums from the equality comparison, 172 guns each, run in parallel. Read these ratios as approximate:

| request | after / before |
| --- | ---: |
| barters on | 0.27 |
| large stash | 0.29 |
| Sweet Spot, final solve | 0.69 |
| MOA limit | 0.81 |
| low trader levels | 0.88 |
| price, ergonomics and weight limits | 1.09 |
| TrueErgo with Prevent Overswing and a price limit | 0.94 |

## Checks

- **Old against new solver in one process**, 172 guns times 18 kinds of request (plain; three single-axis weightings; Explore weights; the three payoff endpoints;
  tolerance 1e-9; barters; low trader levels; limits; MOA; stash; Sweet Spot; TrueErgo; Prevent Overswing; both with a price limit): 3,096 pairs, 0 different
  statuses, 0 certificates lost, 0 scores beyond the tolerance.
- **Against the exhaustive oracle**: the long count gates (2,000 fuzz and 600 MOA worlds, and the ledger) pass, F04 27 of 27. 600 more grouped-slot worlds: no wrong proof, no proof lost.
- **Reference suite**, with the pinned raw documents restored: 753 of 753 tests pass, and `baseline.json` is unchanged.
- **Random requests against exhaustive solvers** whose search and rules are separate code: 0 wrong answers and 0 false certificates. The largest Precise score difference is 3.0e-8.
  - 1,928 requests on real guns, with uneven weights and random limits: 1,368 against the complete frontier of 40 guns (308 of them TrueErgo or Prevent Overswing), and
    560 against FORGE, the depth-first solver of db4tarkov, on the 36 guns where it finishes and returns only legal builds. One request had no certificate. Its build is
    the optimum, and the base commit gives the same build and the same bound.
  - 648 random small worlds against `runOracle`, with conflicts, closed slots, repeated parts, presets, stash and barters.
  - Planted faults, as a control: one wrong exclusion was caught in all 27 worlds where it reached a row, and a wrong merging rule was caught in worlds and on real guns.
    Both also gave false certificates in full Precise. The later texts do not protect against a wrong merged row, so Lemma X and its tests carry that weight.
  - Not covered: TrueErgo on M4A1, M16A2 and ADAR 2-15, where the exhaustive search does not finish. Barters and stash are covered by the small worlds only.

## Changed test expectations (for sign-off)

No golden file or baseline changed. Precise has one more text to try, and that shows in four test files:

- `solvePrecise.secondOpinion.test.ts`: when all three seeds disagree on every text, `unsettledDisagreements` is 3 (was 2). When every seed is inconclusive, the bound on the
  number of solves is 4 times the seed list (was 3).
- `solvePrecise.groupedSlots.test.ts`: the test that tampers with a grouped point lifts it with the form that was solved.
- `tamper.ts`, `operationsMatrix.harness.ts`: a tight text can have no flow column, so the fault is put into the counts there. The assertions are the same.

## Tests

- `frontend/tests/physical/exclusions.test.ts`: the rows allow exactly the conflict-free trees of 400 random part graphs, with single and repeated copies.
- `frontend/tests/physical/tightSlots.test.ts`: same optimum as the relaxed-edge text, the lifted point satisfies every row of the integer text, the padded rows are
  present, a tight text that lies or fails leaves the node to the plain one, and its build refutes a false lower optimum.
