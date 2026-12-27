# Fast TrueErgo / Prevent Overswing: grouped slots and the solve pool (measured)

2026-12-26, branch `perf/fast-grouped-pool`, base `a546dbe` (v3.6.0). Precise is unchanged.

1. **Grouped slots.** A Fast weighted TED solve (TrueErgo or Prevent Overswing) now uses the grouped slot model that Sweet Spot already used
   (`groupedSlots.ts`): slots with the same candidates share flow columns, about 5,800 to 1,100 columns on a large gun. An integral flow is expanded to
   placements, decoded and validated. Anything else falls back to the original integer model.
2. **Solve pool.** Every Fast solve runs on the pool Precise uses (`parallel-pool.md`, up to 3 workers). The first solve of the next weight nodes
   starts early on the idle lanes, and the three Sweet Spot endpoints really run at the same time. The search is unchanged, so the answers are those of
   the in-thread run.

## Where slots stay ungrouped

- **Payoff-table endpoints** (`FastContext.payoffEndpoint`). An endpoint leaves two axes unpriced, so tied optima differ on them, and the worst values
  of the table come from the build returned. Another tied build would change the final Sweet Spot answer.
- **Weighted TED requests with their own tolerance**, which today means Explore. HiGHS reports a wrong optimum more often on the grouped text when the
  weights are very uneven. Seen first on AK-74N: the better build is feasible in the grouped model (494.98459), and HiGHS returned `Optimal` with
  494.98422 as both value and dual bound. Second weight node, 8 guns, 12 seeds each:

  | weights (ergonomics / recoil / price) | ungrouped, wrong | grouped, wrong | largest error |
  | --- | ---: | ---: | ---: |
  | 1 / 1 / 0.1 | 0 of 96 | 0 of 96 | - |
  | 1e-4 / 1 / 1e-4 (Explore) | 1 of 96 | 17 of 96 | 3.7e-4 |

  Explore asks for 1e-5, so the error can move a point of its curve. The default Fast TED tolerance is 0.1 per unit of weight, far above it. At the
  default tolerance, 23 guns under six weightings (98/1/1, 1/98/1, 1/1/98, 34/33/33, 100/0/0, 0/100/0) gave the ungrouped score in 134 of 138 pairs;
  the other four differ by at most 2.24 against a tolerance of 10 (one higher, three lower).

## Measurements

Pinned snapshot `219443b4...`, bench request (e 1, r 1, p 0.1; flea; trader level 4), Fast, 60 s limit, Node, 16 logical cores. TrueErgo covers all 23
guns above 3,000 candidate edges, the ones Auto solves with Fast; the other rows are samples of them. Before and after runs alternate; the values are
the sum over guns of the median of 3 runs (2 for Sweet Spot TrueErgo), with 4 requests at a time (2 for Sweet Spot TrueErgo).

| request | guns | before | after | slowest gun | scores | builds |
| --- | ---: | ---: | ---: | --- | --- | --- |
| TrueErgo | 23 | 76.1 s | 18.9 s | 7.8 s -> 2.1 s | all equal | 4 are another tied build |
| Prevent Overswing + TrueErgo | 8 | 26.5 s | 7.9 s | 9.2 s -> 2.5 s | all equal | 3 are another tied build |
| Sweet Spot TrueErgo | 14 | 93.8 s | 64.6 s | 22.2 s -> 19.5 s | all equal, payoff tables too | all the same |
| Sweet Spot, no TED | 4 | 3.8 s | 3.4 s | 1.8 s -> 1.6 s | all equal, payoff tables too | all the same |

No gun was slower. Run totals vary by up to 50% between repeats on this machine, so read the ratios as approximate.

Explore TrueErgo, 8 sweeps on 4 guns, one run each: 353.5 s -> 217.3 s in total, and sweeps that reach the 60 s limit fell from 4 to 1. Every target
that finished before has the same build and score.

## Notes

- The first Fast request of a session now loads three workers instead of one in-thread instance, unless a Precise request already did. Memory is that
  of the pool (`parallel-pool.md`); the extra in-thread instance is gone.
- A cancel during a Fast solve is observed at once, as for Precise, instead of after the running solve.
- Where nested workers are unavailable, Fast runs in-thread as before and only the grouping gain remains.
- Precise could use the same grouping (prototype: about 3 times faster on TrueErgo). It needs a proof section and its own decision.

## Tests

- `frontend/tests/physical/solveFast.pool.test.ts`: fake lanes finishing in seeded random order give the in-thread answer on 30 TED worlds in three
  model forms; cancel, deadline backstop, typed failure and worker crash; real workers on MP5, SR-25 and M4A1.
- `frontend/tests/physical/groupedSlots.test.ts`: which requests group their slots; 80 TED worlds, with and without repeated parts, reach the ungrouped
  score within the tolerance.
- `frontend/tests/solver/sweetSpot.test.ts`: no endpoint of the payoff table is solved with grouped slots, and the final solve is.
