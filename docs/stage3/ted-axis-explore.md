# TrueErgo Explore: the ergonomics axis is TED (measured)

2026-12-28, branch `feat/ted-axis-explore-tier2`, base `53f5e6f` (v3.6.8 with the tight grouped text of `model-tightening.md`).

## The problem

With TrueErgo on, a build is judged by TED, which subtracts a penalty for the weight. The two Explore curves with an ergonomics axis still stepped a minimum on raw
ergonomics and plotted it. A step found the least recoil for its ergonomics. It did not find the least recoil for its TED.

## The rule

- With TrueErgo, "ergonomics against recoil" and "ergonomics against price" step a minimum on TED (`minTed`), and the chart, the table and the labels show TED. A point carries
  `ted` beside `ergo`.
- The axis runs from the TED of the low endpoint, which may be negative, to the best TED. A step is at least one point.
- A minimum on ergonomics that the user set stays a limit of every target.
- "Recoil against price", every curve without TrueErgo, and Prevent Overswing without TrueErgo send the same requests as before.

Code: `buildSweepSchedule` (`paretoExplorer.ts`), `sweepsTed` and `displayFrontier` (`exploreSweep.ts`). Proof: `docs/proofs/count-model.md` section 23.

## What the old axis lost

Pinned capture (SHA-256 `219443b4...`), flea, trader level 4, no barters, Precise, 10 steps. For every build of the old curve, the certified best at exactly its TED:

| gun | builds | recoil: worse than the best | largest loss | price: worse than the best | largest loss |
| --- | ---: | ---: | ---: | ---: | ---: |
| M4A1 | 11 | 9 | 4.27 % | 1 of 10 | 1.58 % |
| AK-74N | 10 | 6 | 11.18 % | 3 of 10 | 27.22 % |
| HK 416A5 | 11 | 5 | 3.40 % | 0 of 7 | 0 |
| SVDS | 11 | 4 | 3.82 % | 6 of 11 | 8.64 % |

No target of the new curves is beaten by a build of the old curve that reaches its floor.

## Time

**The four guns.** Whole curves in Node without a solve pool. All versions ran in one process in alternating order, five runs each, with two such processes at a time on a machine with
other work. Median and range in seconds. Every target of every run is certified and every curve is complete. Nearly all of it is CPU time on one thread (the medians of wall and CPU time agree
within 1.5 s).

| gun | axis | before | after | targets |
| --- | --- | ---: | ---: | ---: |
| M4A1 | recoil | 24.9 (24.4 to 28.0) | 21.6 (19.4 to 24.0) | 11 -> 10 |
| AK-74N | recoil | 19.7 (19.4 to 21.8) | 25.6 (24.4 to 27.4) | 10 -> 9 |
| HK 416A5 | recoil | 9.6 (9.0 to 9.7) | 11.0 (10.1 to 12.6) | 11 -> 9 |
| SVDS | recoil | 16.1 (14.2 to 18.2) | 24.1 (21.6 to 29.8) | 11 -> 11 |
| M4A1 | price | 5.1 (4.8 to 5.7) | 4.6 (4.2 to 5.2) | 10 -> 10 |
| AK-74N | price | 5.1 (4.9 to 5.2) | 6.7 (6.3 to 7.7) | 10 -> 10 |
| HK 416A5 | price | 0.8 (0.7 to 1.0) | 0.9 (0.8 to 1.0) | 7 -> 7 |
| SVDS | price | 4.8 (4.6 to 5.3) | 7.5 (7.3 to 8.8) | 11 -> 7 |

Only M4A1 is faster. The two versions solve different targets, so this is the time a user waits, not the speed of the same work. SVDS takes longest compared with before. Its TED floors are harder
to prove: solved one by one with weight nodes, its recoil targets need 126 native solves, against 48 to 64 for the other three guns.

**The 40 slowest guns**, one run per curve, CPU seconds, four processes at a time:

| axis | before | after | after / before, geometric mean | faster / slower by more than 10 % |
| --- | ---: | ---: | ---: | ---: |
| recoil | 872 | 753 | 0.86 | 22 / 10 |
| price | 232 | 285 | 1.20 | 8 / 22 |

The slowest curve takes 44 s (56 s before).

## Why a ladder for sweeps and nodes for one build

The steps state the weight penalty as a ladder over the whole weight range and hand its knots, the floor cuts and the best build to the next step. The ladder rows go into the same texts as a
weight node, the tight grouped text first. The ladder was also measured with the plain grouped text first, and against the same targets solved one by one with weight nodes. CPU seconds
over the 40 slowest guns:

| axis | ladder, tight text (used) | ladder, plain text | nodes |
| --- | ---: | ---: | ---: |
| recoil | 753 | 750 | 929 |
| price | 285 | 321 | 332 |

- **The ladder** takes 18 % less time than nodes over both axes.
- **The tight text** takes 3 % less than the plain one. It is no rule for a gun: the AK-74N recoil curve takes 25.6 s with it and 19.8 s without, M4A1 21.6 s and 24.3 s. It is used because it
  needs no exception for the ladder and its slowest price curve is shorter (12 s against 20 s).
- **The three agree.** On 170 guns, with 4 floors and 3 weightings each (2,040 requests), status, certificate and optimum were the same, within the tolerance. All were certified. The two other
  guns of the capture have no build with these settings.

Weight nodes stay the default for a single build. It has no earlier step whose knots it could use.

A proved answer also moves to a higher floor when the build found below reaches it (`optimization.transfer`). None of the 55 targets of M4A1, AK-74N and HK 416A5 was answered that way. An Explore step
starts above the TED the last step reached, so the last build never covers it. Transfers help a caller with fixed floors (`sweepTedFloors`).

## Floors at the edge of a build

A floor `1e-8` above a reachable TED used to take more than 300 solves or end in an error, because the row tolerance keeps admitting the build that misses it. The floor cut removes that
build. MP5 and SKS, floors 0, `1e-9`, `1e-8`, `1e-7` and `1e-6` above the best build's TED: every answer is certified, with at most 3 solves for MP5 and 19 for SKS (10 with the ladder).

## Tests

- `tests/solver/exploreSweep.test.ts`: the schedule, the display filter, the curves that must not change, and whole curves on a small world.
- `tests/solver/tedAxisExplore.pinned.test.ts`: three builds of the old axis per gun against the best at their TED, and a whole HK 416A5 curve.
- `tests/physical/tedBoundary.pinned.test.ts`: the floors above.
- `tests/runtime/requestDomainPin.test.ts`: its golden file is unchanged. The TED axis is the fourth deliberate change in `withSweepChanges`. It affects 24 of 186 runtime entries: the steps and
  schedules of the two corpus requests with TrueErgo, on the price and recoil curves.
