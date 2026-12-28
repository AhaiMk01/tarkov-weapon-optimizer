# The frontier DP in production (measured)

2026-12-28, branch `feat/tier1-frontier-dp`, base `ccf8f07` (v3.6.8). Implements ADR 0014. The tables of time and memory were measured on the
previous base, `f76ae0a`. One more run of the ten curves on `ccf8f07` gave the same points and floors, and the same times (M4A1 5.7 s and 1.0 s).

A Precise request goes to the frontier DP first. It answers with an exact certificate (`proof_authority: 'frontier_dp_closure'`, gap 0) or hands the request to the
Precise MILP unchanged (`native_two_seed`), with the time that is left. `optimization.frontier_fallback` says why it did.

## Where it is

| File (`frontend/src/solver/physical/frontier/`) | What it does |
| --- | --- |
| `eligibility.ts` | Gate 1: one row per field of `SolveParams` |
| `coordinate.ts` | Gate 2: lossless packing of ergonomics, weight and cost into doubles |
| `fuse.ts` | Gate 3: the limits, the deadline and the cancel |
| `frontier.ts`, `labels.ts` | The DP for one base: labels, rule sets, exact pruning |
| `closure.ts`, `ted.ts`, `parts.ts` | The best build over all bases, with exact TED floors and the tie rule |
| `attempt.ts` | One attempt: a request or a whole Explore curve. Checks the build with the production validator |

`solver.ts` (`solveExact`) routes one request and `workerRuntime.ts` (`driveExplore`) routes one curve. `exactSolver: { kind: 'milp' }` forces the MILP. Tests of the
MILP need it, because the DP now answers most small requests.

## What the ADR left open

- **Ties.** After score, TED and weight, higher raw ergonomics wins, then the smaller part list: fewer parts first, then id by id. The ADR says "the smallest sorted
  list". Plain dictionary order cannot be used while partial builds are compared: `[a]` sorts before `[a, b]`, but `[a, c]` sorts after `[a, b, c]`.
- **Count limits are per cost weighting.** A TED curve needs two weightings, one for the low endpoint and the steps and one for the high endpoint. For M4A1 they
  need 232 million label pairs together. The 10 s limit covers the whole attempt.
- **Pruning work** is counted as well, as the ADR asks. The limit is 50,000,000 staircase reads and writes for one weighting.
- **A stop of the request itself.** When a curve is cancelled or runs out of time, the finished points stay. The MILP would have no time to compute them again. A
  limit of the DP still sends the whole curve to the MILP.
- **Progress of a curve that falls back.** Points shown while the DP ran are replaced by the first progress message of the MILP run.
- **Sweet Spot endpoints stay on the MILP.** Another tie rule there would move the payoff table, and with it the builds.
- **Plain requests use the DP too**, not only TrueErgo and Prevent Overswing.

## Numbers

Labels are compared as whole numbers in doubles, so the comparisons are exact. Two places still use rounded doubles, and both had to be made safe:

- **The sums are kept below 2^51**, not 2^53. `approx` finds the lattice point of a packed sum by a division. Close to 2^53 the quotient can round to the next point, and a weight then
  reads as over its cap. That produced a false proof that no build exists. `approx` also corrects the point when the rest falls outside its range. A request that needs more bits goes to the MILP.
  None of the 13,210 requests tried on real guns does (172 pinned and 175 live guns, fifteen weightings each with and without barters, and 200 random slider settings on seven guns).
- **A rounded value only decides when it is clear.** The scan skips a label when its rounded score is below the best one by more than a margin. The margin is `1e-8` times the size of the terms before
  they are subtracted, for both labels: a score can be a small difference of two large terms. TED is such a difference as well, so its terms count as 200 and not as the TED itself. The weight cap has
  the same kind of margin. Everything inside a margin is compared with exact rationals.

A lookup table is checked against `tableCells` (4,194,304) before it is allocated. The largest one on the 172 guns has 106,704 cells.

## Time

**Explore, 15 steps, the built app in headless Chrome 159**, a fresh tab for each curve, pinned capture (`reference/source/raw`), default market settings. "Before" is a
build of `f76ae0a`, one run. "After" is the median of three runs for recoil and one run for price. Seconds, as the page waits.

| gun | recoil: before | after | price: before | after |
| --- | ---: | ---: | ---: | ---: |
| M4A1 | 20.2 | 5.6 | 3.8 | 1.0 |
| AK-74N | 23.2 | 0.33 | 6.1 | 0.22 |
| HK 416A5 | 9.2 | 0.74 | 0.97 | 0.22 |
| SVDS | 17.5 | 0.19 | 5.6 | 0.11 |
| SR-25 | 10.2 | 0.48 | 4.6 | 0.21 |

Every point of every curve is certified in both builds. The floors are identical. TED and recoil agree at every point as shown. Four recoil points are 168 to 4,747 roubles cheaper now
and none is dearer.

**All 172 pinned guns in Node**, one TrueErgo build each under the production limits, four processes at a time beside other work:

| weights (ergonomics / recoil / price) | answered | median | slowest |
| --- | ---: | ---: | ---: |
| 0.01 / 1 / `1e-8`, as an Explore step sends them | 168 | 24 ms | 5.8 s (M4A1) |
| 33 / 34 / 33, the default triangle | 168 | 13 ms | 0.7 s |

Two of the 168 are proved to have no build. The same four guns are refused in both rows, because a preset supplies several free copies of a part that can repeat beyond them: MPX, SV-98,
T-5000M and AXMC. No gun reached a limit.

## Memory

Resident memory of the whole tab (anonymous pages), recoil curve, same runs:

| gun | idle tab, before / after | peak, before | peak, after |
| --- | ---: | ---: | ---: |
| M4A1 | 139 / 97 MB | 415 MB | 315 to 357 MB |
| AK-74N | 139 / 97 MB | 390 MB | 141 to 150 MB |
| HK 416A5 | 139 / 97 MB | 288 MB | 189 to 194 MB |
| SVDS | 139 / 97 to 101 MB | 359 MB | 115 to 119 MB |
| SR-25 | 139 / 97 MB | 287 MB | 136 to 138 MB |

The M4A1 curve adds 220 to 260 MB to the idle tab. One M4A1 build adds about 185 MB. A curve needs more because the labels of both weightings are held at once. After a curve
the worker's buffers are at 0.9 to 10.8 MB, the same as with the MILP. The ADR's 251 MB was measured on a bare test page with one weighting.

## Evidence

In `npm run test:reference` (`reference/harness/frontier*`), with no tolerance against the oracle:

- **Oracle:** 2,304 ledger requests with 28,296 answers, and 24 seeded worlds with 280 requests and 2,992 answers. `FRONTIER_WORLDS` and `FRONTIER_WORLDS_SEED` run more. 225 other
  worlds passed during development.
- **Closure check:** complete on the ledger and the worlds, a sample on the five guns.
- **Planted faults:** the oracle catches all five. The closure check catches the four it can see. It looks at one base at a time, so a missing base is for the oracle alone.
- **Parity:** on the five guns the DP is never below the MILP and at most `1.3e-8` above it. Tight memory limits give the same build.

`tests/physical/frontierDp.test.ts` and `tests/runtime/frontierCurve.test.ts` trip every limit and check the reason, the MILP answer and the release of the memory. The ledger ratchet
passes twice against the same `baseline.json`: as production runs, and with the MILP forced.

## Limits

- Phones were not measured.
- Auto still sends a TrueErgo or Prevent Overswing build with more than 3,000 candidate edges to Fast, although the DP answered all 23 such guns of the capture within 0.7 s at the default weights. That rule
  is in `precisionMode.ts` and was not changed here.
- Two parts of the MILP path certify an empty result without a native solve: a required slot that nothing can fill, and a TED floor no build reaches. They carry `native_two_seed`, because they
  belong to that solver and ADR 0014 names only two authorities.
