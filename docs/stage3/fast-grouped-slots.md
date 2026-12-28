# Fast TrueErgo / Prevent Overswing: grouped slots (measured)

2026-12-26, PR #81, base `a546dbe` (v3.6.0). Precise is unchanged.

A Fast weighted TED solve (TrueErgo or Prevent Overswing) now uses the grouped slot model that Sweet Spot already used (`groupedSlots.ts`): slots
with the same candidates share flow columns, about 5,800 to 1,100 columns on a large gun. An integral flow is expanded to placements, decoded and
validated. Anything else falls back to the original integer model.

## Where slots stay ungrouped

- **Payoff-table endpoints**, until 2026-12-27. Tied builds changed the table, and grouping returns another tied build. The ergonomics and recoil endpoints
  now settle their ties, and all three group (`sweet-spot.md`, "Ties at the endpoints").
- **Weighted TED requests with their own tolerance**, which today means Explore. HiGHS reports a wrong optimum more often on the grouped text when the
  weights are very uneven. Seen first on AK-74N: the better build is feasible in the grouped model (494.98459), and HiGHS returned `Optimal` with
  494.98422 as both value and dual bound. Second weight node, 8 guns, 12 seeds each:

  | weights (ergonomics / recoil / price) | ungrouped, wrong | grouped, wrong | largest error |
  | --- | ---: | ---: | ---: |
  | 1 / 1 / 0.1 | 0 of 96 | 0 of 96 | - |
  | 1e-4 / 1 / 1e-4 (Explore) | 1 of 96 | 17 of 96 | 3.7e-4 |

  This looks like the defect of `dropped-cut-coefficients.md`, fixed on 2026-12-27. Explore was not measured again and stays ungrouped.

  Explore asks for 1e-5, so the error can move a point of its curve. The default Fast TED tolerance is 0.1 per unit of weight, far above it. At the
  default tolerance, 23 guns under six weightings (98/1/1, 1/98/1, 1/1/98, 34/33/33, 100/0/0, 0/100/0) gave the ungrouped score in 134 of 138 pairs;
  the other four differ by at most 2.24 against a tolerance of 10 (one higher, three lower).

## Measurements

Pinned snapshot `219443b4...`, bench request (e 1, r 1, p 0.1; flea; trader level 4), Fast, 60 s limit, Node, 4 requests at a time. TrueErgo covers all
23 guns above 3,000 candidate edges, the ones Auto solves with Fast; the second row is a sample of them. Before and after runs alternate; the values are
the sum over guns of the median of 3 runs.

| request | guns | before | after | slowest gun | scores | builds |
| --- | ---: | ---: | ---: | --- | --- | --- |
| TrueErgo | 23 | 82.2 s | 22.7 s | 7.0 s -> 2.1 s | all equal | 4 are another tied build |
| TrueErgo + Prevent Overswing | 8 | 51.3 s | 22.8 s | 17.2 s -> 7.7 s | all equal | 3 are another tied build |

None of these 31 requests was slower. A wider paired run (1,433 Fast requests on all 172 guns, with limits, low trader levels, repeats and single-axis
weights) gave matching statuses, 1,233 of 1,238 equal scores, 4 lower and 1 higher by at most 2.04 against a tolerance of 10, and 940 → 402 s in total.
Some short requests do get slower: 15 pairs by over 20% and over 50 ms, at most 0.4 s (M4A1 with ergonomics only: 0.47 → 0.73 s, median of 5). Run totals vary by up to 2.5 times between repeats on this machine, so read the ratios as approximate.

Sweet Spot, Explore-weight and plain Fast requests give HiGHS exactly the texts and options they gave before (20 requests on 4 guns, hashed), so their
answers and times are unchanged.

## Not done

- **Fast on the solve pool** (`parallel-pool.md`). Built and tested on this branch (commit `bb9e9f0`), then removed: the owner does not want the pool for
  Fast now (2026-12-26). It cut Fast Sweet Spot TrueErgo by about a third (14 guns, 93.8 s to 64.6 s) and added little to TrueErgo once slots are grouped.
- **Grouped slots in Precise.** Done later under its own rules: `precise-grouped-slots.md`.

## Tests

- `frontend/tests/physical/groupedSlots.test.ts`: which requests group their slots; 80 TED worlds, with and without repeated parts, reach the ungrouped
  score within the tolerance.
- `frontend/tests/solver/sweetSpot.test.ts`: tied ergonomics and recoil optima give the same table in any part order.
