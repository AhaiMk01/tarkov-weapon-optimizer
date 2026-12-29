# ADR 0014: Frontier DP Closure Certificates

## Status

**Accepted (2026-12-28).** Implemented in `frontend/src/solver/physical/frontier/`. What the implementation settled where this text leaves a choice, and its own measurements, are in
`docs/stage3/frontier-dp.md`. The numbers below come from the prototype, measured in a real browser Web Worker.

This record amends two others:

- **ADR 0004 sections 3 and 4**, with the glossary entry for Physical Certificate. They tie `certified_optimal` to bounds from the native solver. The glossary text
  changed together with the implementation.
- **ADR 0010 Gate B**, which asks an exact reduction to keep every tied optimum. The frontier DP keeps the optimum value and one build that reaches it. It is a second
  solver, not a reduction of the MILP, so the gates in Decision 4 apply to it instead.

It also changed how `requestDomain.ts` computes two tie-break weights (Decision 3).

This record says **frontier DP** (a dynamic program over partial builds) and **Precise MILP** (the current Precise solver). The design notes called them Tier 1 and
Tier 2, but the glossary already uses those names for the scopes of model preparation. A **label** is one partial build that the DP keeps.

## Context

A TrueErgo (TED) sweep asks for the best build at each of about 15 TED floors. The Precise MILP solves each floor from scratch, with a spatial search over weight.
Two costs follow:

- Each floor takes one to several seconds, even with the solve pool.
- A floor just above a reachable TED value can loop. The exact row rejects the build, the native tolerance lets it back in, and splitting the weight range does
  not remove it. The MILP needs a no-good cut to get out.

The frontier DP avoids both. It walks the acyclic part graph once and keeps every partial build that no other partial build beats on ergonomics, weight and cost.
A TED floor only filters the finished list, so all 15 floors share one frontier. Floors are compared as exact rationals, so there is no boundary loop.

It does not replace the MILP. Its size depends on how many statistics a partial build must carry, and it has no useful worst-case bound. The MILP takes every
request the frontier DP refuses or gives up on.

### What was measured

Headless Chrome 159, a real Web Worker, one thread, a shared 16-core machine. "Pinned" is the ADR 0013 snapshot (172 guns). "Live" is the regular-mode data of
2026-12-28 (175 guns). Requests minimise recoil with a price weight of 0 or `1e-8`. Explore uses `1e-8` for
the axis the player ignores.

| All guns, 15 floors | Pinned, 0 | Pinned, `1e-8` | Live, 0 | Live, `1e-8` |
|---|---:|---:|---:|---:|
| Answered | 172 of 172 | 168 of 172 | 175 of 175 | 171 of 175 |
| Time, median | 4.8 ms | 9.2 ms | 6.5 ms | 12.3 ms |
| Time, p99 | 161 ms | 2.7 s | 215 ms | 2.7 s |
| Time, max | 161 ms | 4.0 s | 224 ms | 5.2 s |
| Most labels in one step | 110,818 | 531,204 | 144,942 | 750,081 |

"Answered" includes two guns proved to have no build. The times were taken without the in-place pruning of Decision 3. With it, the slowest default request took 5.8 s in
a separate run outside the browser.

The lossless packing (Decision 3) refused no gun. The four refusals at `1e-8` are guns where a preset supplies several free copies of a part that can also be bought again.

| 15 TED floors, pinned data | Frontier DP, 0 | MILP with pool, 0 | Frontier DP, `1e-8` | MILP with pool, `1e-8` |
|---|---:|---:|---:|---:|
| M4A1 | 169 ms | 24.8 s | 4,367 ms | 32.2 s |
| AK-74N | 69 ms | 31.6 s | 563 ms | 27.4 s |
| HK 416A5 | 36 ms | 11.7 s | 434 ms | 19.5 s |
| SVDS | 26 ms | 26.3 s | 49 ms | 20.5 s |
| SR-25 | 26 ms | 14.7 s | 207 ms | 22.6 s |

The MILP column is the current production Precise pipeline with the default solve pool, plus a TED floor option. It solves each floor on its own. It certified
every point, and every score agreed within the MILP tolerance.

## Decision

### 1. A closure is its own proof authority

`physical_certificate` keeps its values. A new field says what the proof rests on:

| `proof_authority` | What was done | What it proves | Gap |
|---|---|---|---|
| `native_two_seed` | HiGHS solved the model with two seeds, and a third on disagreement | No build beats this one by more than the tolerance | At most the tolerance |
| `frontier_dp_closure` | Every partial build was generated, and dropped only when another one is at least as good for every completion | No build scores higher | Exactly 0 |

Rules:

- **Never relabel.** A closure must not be reported as a two-seed certificate, and it must not fill in native fields such as solve counts, seeds or dual bounds.
  The field is required on every certified answer, so a missing authority is a type error.
- **A closure is complete or it is nothing.** A run stopped by a fuse, a deadline or a cancel has no certificate, no bound and no "best so far" to publish.
- **An empty closure is a proof.** If the frontier is complete and no label meets the constraints, the answer is `certified_infeasible`.
- **The build is still checked.** The production validator must accept the published build, as for the MILP. A rejection is an internal fault, and the request goes
  to the MILP.
- **The claim covers binary64 inputs.** "Exact" means exact over the source numbers as stored, with the objective evaluated in rational arithmetic. Lower and upper
  bound are the same rational. The response carries its nearest double.
- **MOA stays fenced.** ADR 0006 still applies: an answer that depends on MOA is never certified, whichever solver finds it.

Running the closure twice would prove nothing, because it is deterministic and would repeat its own mistake. Two seeds guard against native numerical faults. A
closure has to be guarded by independent checks before release, which is Decision 4.

**What the player sees.** The status line says "Proved optimal" or "Proved infeasible" for both solvers, then the time and which solver answered: `DP` or `MILP`
(owner decision 2026-12-29; until then the player was not told). The name comes from `optimization.engine`, never from the certificate, because a build without a
proof has a solver too. An Explore comparison whose weapons were answered by different solvers says `DP + MILP`, and its Details list the weapons of each. The
Details pane also shows the difference between the proofs:

- Closure: "Every combination was compared. No build scores higher." The gap is shown as 0, without a tolerance.
- Two seeds: the current text, "the proved optimum within the solver tolerance", with the bounds, gap and tolerance.

The current detail string says "The Precise search finished". It needs a second version for closures, in all 16 languages. The words "frontier", "closure" and
"label" do not appear in player text, and "DP" only as the name of the solver.

### 2. Ties: the same score, and one solver per curve

The frontier DP resolves price ties exactly. The MILP only promises a score within its tolerance, which is `1e-5` by default. With a price weight of `1e-8`, that is worth up to one million
roubles, so the MILP may return a dearer build and still be right. In the five-gun comparison at `1e-8` this happened at 29 of 75 points. The extra cost was at most 5,867 roubles.

The contract:

1. **Score parity is guaranteed.** For the same request, `0 <= score(DP) - score(MILP) <= tolerance(MILP)`. Anything else is a defect in one of them.
2. **Build identity is not guaranteed across solvers.** The interface must not suggest it.
3. **One curve, one solver.** All points of an Explore curve come from the same solver. If a fuse stops the frontier DP, the MILP recomputes the whole curve. No
   DP point is kept. Otherwise neighbouring points could differ in price for no visible reason.
4. **The frontier DP is deterministic.** Among equal scores it prefers higher TED, then lower weight, then the smallest sorted list of part ids. The rule must also
   decide between labels with equal coordinates, not only in the final scan.
5. **Price must be in the score to be compared.** At a price weight of exactly 0 the labels carry no price, so the DP cannot prefer the cheaper of two tied builds.
   Optimize (except Sweet Spot) and Explore always send a price weight above 0, and that must stay so.

Not decided here: the MILP could solve a second time for the cheapest build within its tolerance. That would close most of the gap in point 2 at the cost of extra
solves. This record does not require it.

### 3. Three gates, all failing closed

A request reaches the frontier DP only through these gates. Every refusal sends it to the MILP, unchanged, with the remaining time. A refusal is not an error, and
the reason goes to telemetry.

**Gate 1: a whitelist of request fields.** `eligibility.ts` holds one row per field of `SolveParams`. A new field without a row does not compile. An unknown field at
run time is refused.

| Request | Frontier DP | Why |
|---|---|---|
| TED floor, Prevent Overswing, minimum ergonomics, maximum weight | Yes | Read from coordinates a label already has |
| Magazine and sighting minimums, includes, excludes, trader and market filters, stash | Yes | Requirement bits, or the shared request domain |
| Recoil caps, vertical and sum, when the cost is recoil alone (price weight 0) | Yes | Both are one bound on the same modifier sum (Recoil Cap Collapse) |
| Recoil caps when the cost includes price | No | Needs a fourth coordinate |
| MOA cap | No | Needs a fourth coordinate and its own proof work |
| Price cap | No | Needs a fourth coordinate, and the cost is high for ordinary budgets |
| Sweet Spot (Tchebycheff) | No | The score is not a sum over parts |
| Positive gear modifier | No | The rule that skips base builds assumes a factor of at most 1 |
| Several free or bundled copies of a part that can also be bought | No | The price of a copy depends on how many are used elsewhere |

The three "fourth coordinate" rows were measured, not assumed. A prototype carried the extra statistic through the DP for 20 guns. "Tight", "medium" and "loose"
place the cap 25%, 60% and 125% of the way from the lowest possible value to the uncapped optimum (recoil: 2%, 10% and 30% above the best recoil).

| Extra cap | Price weight 0: median time ratio, slowest gun | Price weight `1e-8`: median time ratio, slowest gun |
|---|---|---|
| Price, tight | 1.3x, 5.4 s | 0.6x, 9.0 s |
| Price, medium | 3.6x, over 20 s | 1.7x, over 20 s |
| Price, loose | 9.9x, over 20 s | 2.9x, over 20 s (2 guns) |
| MOA, tight to loose | 1.0x to 1.2x, 0.6 s | 0.9x to 1.7x, over 20 s |
| Recoil sum, tight to loose | 0.8x to 1.1x, 0.3 s | 0.8x to 1.0x, over 20 s |

The ratio divides the time for 15 floors with the cap by the time without it. Runs were stopped at 20 s. Every stop was M4A1 or, for a loose budget, TX-15 DML. The
prototype's score matched the production Precise solver on 29 of 30 capped requests (five guns, price weight 0). The
thirtieth passed 20 s in the prototype.

Read together:

- **Price is the expensive one.** Pruning against a tight budget works, but a medium or loose budget keeps many builds that differ only in price. This holds at both
  price weights.
- **MOA and recoil sum are cheap for most guns, not for the heaviest.** At price weight 0 they cost almost nothing. At `1e-8`, which is what Explore sends, the label
  carries price as well, and M4A1 goes past 20 s.
- **MOA has two more obstacles.** The threshold depends on the barrel and is not a binary64 number, so the lossless packing below does not cover it. Its answers can
  never be certified (ADR 0006), so a closure adds less.
- **A cap that does not bind should need no coordinate.** If the uncapped winner meets the cap, it is also the capped winner. A later version can try this first. It was
  not measured.

MOA caps, and recoil caps with a price weight, are the best candidates for a later amendment. Each needs its own exact coordinate and its own Decision 4 evidence.

**Gate 2: lossless coordinates.** Each number is split into a decimal lattice point and its binary64 residual, then packed into a double. A tree pass in integer
arithmetic checks that no sum can overflow or carry. If the check fails, the request is refused. Nothing is ever rounded to fit. A part graph with a cycle is
refused here too, although preparation already rejects it.

Packing refusals came only from weights, never from part data:

| Weights (five guns, except the last row) | Refused |
|---|---|
| Whole-number sliders, none at 0 (100 sampled) | 0 |
| Price slider at 0, computed today as `k * 1e-4` | 33 of 100 |
| Recoil slider at 0, computed today as `k * 1e-6` | 27 of 100 |
| The same two, computed as `k / 1e4` and `k / 1e6` | 0 of 100 |
| Weights of one third | 160 of 172 guns |

The products `k * 1e-4` and `k * 1e-6` pick up a rounding error (`3 * 1e-4` is `0.00030000000000000003`). The adoption change must use the division, which is
correctly rounded.

**Gate 3: a fuse.** The label cap alone does not bound memory. In the first prototype M4A1 at `1e-8` reached 845 MB in a fresh tab with only 151,021 labels in its
largest step. Two things that nobody counted caused it: a lookup table for early pruning, and scratch arrays kept once per base build. So the fuse has these parts:

| Limit | Value | Reason |
|---|---|---|
| Labels held in one step | 1,000,000 | Covers every default request on both data sets (the most was 750,081) |
| Early-pruning table | 4,194,304 cells (32 MB) | Larger tables did not save time. 1,048,576 cells made M4A1 three times slower |
| Scratch memory | Shared by all bases of a request | It was the largest single part of the 845 MB |
| Pruning while a step is built | Every 262,144 candidates | Keeps the largest step near 270,000 labels, also for hard requests |
| Label pairs | 150,000,000 | The heaviest default request needs 118 million |
| Time for the attempt | 10 s, never more than the request has left | Pairs do not count pruning work: one request took 10 s on 20 million pairs |
| Cancel | The request's own (ADR 0004) | Checked during the work |

The first four rows limit memory. The pair and time limits were chosen from the measurements and were not tested at other values.

Peak memory of a fresh tab, including the page itself, without the pair and time limits:

| Request | Without the memory limits | With the memory limits |
|---|---:|---:|
| M4A1, `1e-8` | 845 MB | 251 MB |
| AKMSN, magazine and sighting minimums | 7.25 million labels | 193 MB, 262,472 labels |
| M4A1, barters allowed | not measured | 358 MB |

Without in-place pruning, a 1,000,000 label cap stops at 222 to 361 MB, 2,000,000 at 308 to 376 MB, and 4,000,000 at 515 MB. A larger cap covers no additional
default request, so 1,000,000 stays.

All limits but the time limit are counts, so they stop the same request at the same place on every device. The adoption change should count pruning work as well
and set that limit so the time limit is rarely reached.

Every default request stays inside the limits. Two kinds of request do not: M4A1 with barters allowed, and M4A1, M16A1 and ADAR 2-15 with magazine and sighting
minimums. A few AK-pattern guns with those minimums come close to the time limit or pass it. The MILP takes all of these.

When a fuse trips, the attempt drops all its arrays before the MILP starts. In the browser the worker's buffers returned to their starting size (for M4A1, 11.0 MB
before and after), and process memory returned to within about 1 MB. The MILP then certified all five test requests in the same worker. An attempt stopped by the label cap
had used 0.1 to 3.2 s. With every limit on, an attempt can use at most 10 s.

### 4. Evidence required before any production code ships

These run in `test:reference`, and the ratchet applies to them:

1. **Independent oracle.** Small generated worlds, enumerated in exact rational arithmetic from the raw data, without importing production code. Floors are placed
   exactly on reachable TED values as well as between them. Score, emptiness and the published build are compared.
2. **Independent closure check.** A second program rebuilds which slots each partial build can still reach, from the raw part graph. It confirms that every
   combination is either kept or beaten by a kept label. It must not import the solver's rule for forgetting conflicts. An earlier checker did, and passed a build
   that the validator rejected.
3. **Planted faults.** Each must be caught by the oracle, and by the closure check where it applies: forget a blocked slot at once, forget conflicts after each slot,
   drop one undominated label per step, round a coordinate, omit a base. A check that catches nothing is not evidence.
4. **Parity with the MILP.** On real guns, the score rule of Decision 2 at every floor.
5. **Same answer with and without the memory limits.** Pruning in place and the table limit must not change an exact score. The prototype gave identical scores on
   168 guns at 2,658 points.
6. **Fuse tests.** Each limit is tripped on purpose. The test checks the reason, that the MILP answers, and that memory is released.

Real guns are too large for a full closure check, so it samples there. That is a limit of this evidence.

## Consequences

- A 15-point TED sweep becomes a fraction of a second for most guns, and up to about 5 s for the largest. Overswing and TED-floor requests gain as well.
- Production gains a second exact solver, and it must be maintained. The two share the blueprint, the request domain and the validator, so a fault there affects
  both. Only the oracle is independent of all three.
- Every consumer that reads certificates must accept the new authority: response types, Details pane, Explore classification, exports, benchmarks and telemetry.
- New market data can raise label counts at any time. The fuse turns that into a slower answer, not a wrong one or a crashed tab.
- A frontier lives for one request. No new cache is added (ADR 0012).
- Phones were not measured. The memory figures come from desktop Chrome.

## Rejected alternatives

- **No fuse.** The design notes expected M4A1 at `1e-8` to run out of memory. It did not: it finished in 4.6 s on a desktop, using 845 MB in a fresh tab and up to
  997 MB in a worker that had already loaded every gun. That is still too much for a browser tab, and other requests need up to 48 times as many labels.
- **A label cap as the only fuse.** Any cap from 500,000 to 4,000,000 would have let the 845 MB case through.
- **Rounding coordinates to a decimal grid with a margin (`EDGE = 1e-9`).** Two parts that sit `9e-14` kg off the grid were rounded over a weight cap, and the solver
  reported that no build exists. The build was legal. Rounding turns a proof into a guess, so numbers that do not fit are refused.
- **Forgetting a slot conflict when the part that owns the slot is placed.** The blocked slot may still be filled later. The solver then returned an illegal build. A
  blocked slot must be remembered until nothing can fill it.
- **Reporting a closure as a two-seed certificate.** It would claim a check that was not made and hide a stronger result.
- **Keeping DP points when a fuse trips in the middle of a curve.** It mixes two tie rules in one curve.
- **Replacing the MILP.** It still has to answer price caps, MOA caps, Sweet Spot and every refused or stopped request.
