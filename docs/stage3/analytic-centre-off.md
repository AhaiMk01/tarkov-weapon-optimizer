# HiGHS without the analytic centre (measured)

2026-12-28, branch `perf/highs-analytic-centre-off`, base `bbd227d` (v3.6.8). Precise and Fast.

## What changed

Every physical solve now sets `mip_find_analytic_centre` to `false` (`nativeSolveOptions`, `nativeSolve.ts`). HiGHS has it on by default. It is one more interior
point solve at the root node. HiGHS uses the point it finds to fix columns and to round to a solution.

The step costs more than it gives. On 59 recorded models, the functions that run only with the step on took 8.0 percent of the solver time, and turning it off saved
7.8 percent.

The model, the tolerances, the presolve policy, the seeds, the second opinion and the proof gate are unchanged.

## Speed

Both tables were measured on one Linux machine (Core i7-10700KF, 8 cores, Node 24.13). They hold no Windows runs.

- **Requests.** Live data of 2026-12-27, the worker path in Node with the pinned WASM build, flea, trader level 4.
- **Order.** Each request ran with both settings one after the other in the same process. The order alternated, and each gun had one run that was not timed first.
- **Load.** Three processes ran at a time at low priority. Another program used about two cores all the time, and builds ran now and then. CPU time is therefore
  the better measure.
- **Values.** Seconds, summed over the guns, the median of 5 repeats. A change is the median of the 5 changes, and the range covers all 5. The change in the last
  row compares the two sums, and it depends on this mix of requests.

The 23 guns above 3,000 candidate edges, every fourth gun in the last two requests:

| Request | Guns | CPU before | CPU after | CPU change (range) | Wall before | Wall after | Wall change |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: |
| Weighted, Precise | 23 | 6.5 | 5.7 | -11.9% (-16.5% to -9.1%) | 6.1 | 5.3 | -13.2% |
| Weighted, Fast | 23 | 12.9 | 10.0 | -22.3% (-23.8% to -22.0%) | 12.5 | 9.6 | -23.4% |
| TrueErgo, Precise | 23 | 30.4 | 25.8 | -16.7% (-17.4% to -15.2%) | 29.4 | 24.7 | -16.2% |
| TrueErgo, Fast | 23 | 14.1 | 12.0 | -13.6% (-16.7% to -12.8%) | 13.8 | 11.7 | -15.2% |
| Prevent Overswing, Precise | 23 | 16.9 | 13.9 | -19.4% (-21.1% to -16.4%) | 16.4 | 13.4 | -19.4% |
| Prevent Overswing, Fast | 23 | 6.9 | 5.7 | -17.6% (-22.7% to -13.4%) | 6.8 | 5.5 | -19.3% |
| Recoil only, Prevent Overswing, Precise | 23 | 20.5 | 18.4 | -10.8% (-11.4% to -10.3%) | 20.0 | 17.5 | -11.9% |
| Recoil only, Prevent Overswing, Fast | 23 | 10.5 | 9.6 | -8.1% (-11.4% to -6.3%) | 10.2 | 9.3 | -7.7% |
| Ergonomics only, TrueErgo, Precise | 23 | 32.7 | 29.1 | -11.0% (-11.9% to -10.4%) | 31.9 | 28.2 | -11.5% |
| Ergonomics only, TrueErgo, Fast | 23 | 15.2 | 13.8 | -9.1% (-10.1% to -8.0%) | 14.8 | 13.5 | -8.4% |
| Price and ergonomics limits, Precise | 23 | 6.7 | 5.6 | -15.7% (-17.5% to -12.1%) | 6.3 | 5.4 | -15.2% |
| Price and weight limits, TrueErgo, Precise | 23 | 21.5 | 18.1 | -16.7% (-19.3% to -14.6%) | 20.5 | 17.1 | -17.3% |
| Price and weight limits, TrueErgo, Fast | 23 | 8.1 | 7.0 | -14.9% (-15.3% to -10.8%) | 7.9 | 6.6 | -15.3% |
| Limits few guns can meet, Precise | 23 | 6.9 | 6.7 | -1.3% (-3.2% to -0.9%) | 6.5 | 6.4 | -1.8% |
| Sweet Spot, Precise | 23 | 57.4 | 52.2 | -9.5% (-10.5% to -8.8%) | 56.2 | 50.4 | -10.3% |
| Sweet Spot, Fast | 23 | 39.5 | 35.7 | -8.9% (-10.9% to -8.4%) | 38.5 | 35.3 | -9.6% |
| Sweet Spot, TrueErgo, Precise | 23 | 144.4 | 131.7 | -9.0% (-11.1% to -8.4%) | 141.2 | 127.8 | -9.5% |
| Sweet Spot, TrueErgo, Fast | 23 | 95.5 | 89.1 | -7.3% (-7.7% to -6.7%) | 94.2 | 88.0 | -7.5% |
| Lowest MOA | 23 | 28.2 | 26.8 | -6.8% (-10.2% to -5.1%) | 26.5 | 24.7 | -7.0% |
| Explore, recoil ignored | 23 | 90.3 | 77.9 | -13.7% (-14.9% to -12.4%) | 87.7 | 74.8 | -14.5% |
| Explore, recoil ignored, TrueErgo | 23 | 220.8 | 191.3 | -13.3% (-13.7% to -12.3%) | 214.1 | 185.3 | -13.5% |
| Explore, price ignored | 23 | 197.0 | 167.0 | -15.3% (-16.2% to -14.8%) | 194.1 | 163.3 | -15.8% |
| Explore, price ignored, TrueErgo | 6 | 228.9 | 187.5 | -17.5% (-18.7% to -12.4%) | 223.2 | 183.3 | -17.9% |
| Explore, ergonomics ignored | 6 | 108.4 | 101.2 | -5.9% (-8.0% to -4.1%) | 105.4 | 98.4 | -5.9% |
| **All** | | **1420.0** | **1241.7** | **-12.6%** | **1384.2** | **1205.3** | **-12.9%** |

The 152 guns up to 3,000 candidate edges, every second gun where the table says 76:

| Request | Guns | CPU before | CPU after | CPU change (range) | Wall before | Wall after | Wall change |
| :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: |
| Weighted, Precise | 152 | 7.8 | 7.3 | -7.0% (-9.9% to -5.5%) | 7.4 | 6.9 | -6.7% |
| Weighted, Fast | 76 | 3.4 | 3.1 | -9.4% (-11.5% to -4.6%) | 3.3 | 3.0 | -9.2% |
| TrueErgo, Precise | 152 | 25.9 | 24.1 | -6.4% (-9.1% to -4.0%) | 24.9 | 23.2 | -6.4% |
| TrueErgo, Fast | 76 | 5.9 | 5.5 | -8.0% (-10.5% to -6.8%) | 5.6 | 5.2 | -6.7% |
| Prevent Overswing, Precise | 152 | 19.6 | 17.2 | -11.8% (-12.9% to -10.9%) | 19.1 | 16.7 | -12.8% |
| Price and ergonomics limits, Precise | 152 | 10.1 | 9.2 | -7.9% (-12.0% to -6.8%) | 9.7 | 8.8 | -8.5% |
| Price and weight limits, TrueErgo, Precise | 152 | 21.2 | 20.1 | -5.1% (-7.2% to -3.7%) | 20.6 | 19.4 | -5.6% |
| Limits few guns can meet, Precise | 152 | 9.6 | 9.2 | -3.2% (-6.5% to -1.3%) | 9.1 | 8.8 | -3.4% |
| Sweet Spot, Precise | 152 | 63.0 | 58.4 | -7.1% (-8.4% to -6.4%) | 61.0 | 56.9 | -6.8% |
| Sweet Spot, TrueErgo, Precise | 76 | 87.9 | 80.6 | -8.1% (-9.2% to -7.8%) | 85.2 | 77.8 | -8.6% |
| Lowest MOA | 152 | 38.1 | 37.6 | -1.3% (-1.8% to -0.5%) | 36.5 | 36.0 | -1.3% |
| **All** | | **292.4** | **272.3** | **-6.9%** | **282.4** | **263.0** | **-6.9%** |

The CPU time summed over the guns fell for every request, in each of the 5 repeats. Half of the requests
on small guns took under 0.06 seconds of wall time even with the step on, so a player will not notice the difference there.

Some requests get slower. Of the 1,962 pairs of gun and request, 535 took at least 5 percent and 30 ms less CPU time, and 31 took that much more. The largest loss is
0.9 seconds: Fast Sweet Spot on the ADAR 2-15, from 4.3 to 5.3 seconds. Next is the Fast request for ergonomics only on the AKM, from 0.2 to 0.8 seconds.

## Answers

The 1,962 pairs ran 5 times each, 9,810 comparisons in all.

- **Scores.** All equal to the last bit.
- **Statuses.** All equal, with no error.
- **Certificates.** Equal in all but one comparison. There, Explore with TrueErgo on the AK-102 hit the 60 second limit with the old setting, and its last point was
  not certified. The new setting took 50 seconds and certified every point.
- **Builds.** 80 of the 1,962 pairs return another build with the same score.
- **Stats.** 15 of those 80 builds differ in a stat. In 14 of them only the weight differs, and in 4 of the 14 the TrueErgo value that depends on it. In the last one,
  an Explore curve of the AKS-74N that ignores recoil, one point has the same price with ergonomics 77 instead of 76.5 and vertical recoil 71.1 instead of 66.6. The
  weight of Explore points was not compared.

The 45 models on which HiGHS gave a wrong answer or a crash before, or which were kept while looking for one, have the same answers with the step on and off: 8 seeds each,
with `small_matrix_value` at `1e-12` and at `1e-9`. No run gave a wrong optimum or a false `Infeasible`.

## Random campaigns

The oracle solves each world exactly, and production has to agree. All runs used the new setting.

| Campaign | Worlds checked | Native solves | Failures |
| :--- | ---: | ---: | ---: |
| Ledger, count gates | 150 | 4,513 | 0 |
| Seeded worlds, count gates (`COUNT_GATES_LONG=1`) | 1,126 | 104,628 | 0 |
| Adversarial MOA, count gates (`COUNT_GATES_LONG=1`) | 558 | 16,281 | 0 |
| Seeded worlds, grouped slots on and off (`PRECISE_WORLDS=1500`) | 853 | not counted | 0 |
| Adversarial MOA, grouped slots on and off (`PRECISE_WORLDS=1500`) | 1,404 | not counted | 0 |

## The feasibility jump stays on

`mip_heuristic_run_feasibility_jump` looked like a second saving. In earlier runs on a Windows PC, with both off, TrueErgo, Prevent Overswing and
Fast requests of the 23 large guns took 7 to 11 percent less time than with the analytic centre off alone, and no answer in the A/B runs changed.

It costs a certificate. In ledger case `F04-near-cap-min-ergonomics-gap-2e-20` a part misses the ergonomics limit by 2^-20. Without the jump HiGHS returns the bound
249.99999 instead of 250 under all six production seeds, because an integer column may sit 1e-7 off its integer (decision 5b). The guard withholds that bound, so the
right build comes back as `feasible` and not as `certified_optimal`. The ratchet does not allow that, and with the jump on the case is certified. With a miss of 2^-17 or more
the case is certified under both settings.

Turning the jump off therefore needs an owner decision on that case.

## Rejected

Both were tried in the earlier runs on Windows.

- **RINS, RENS and the root reduced cost heuristic off too.** Faster on a sample of small models, but the Precise Sweet Spot request of the Model 1 took twice as long.
- **HiGHS presolve on.** 1.75 times slower on the 70 hardest recorded models, and it has given false answers before (`nativeSolve.ts`).

## When the pin changes again

The name is in `HIGHS_OPTION_TYPES`, so a build without the option fails the loader check. Measure again before keeping it off: a later HiGHS may skip the step by itself
when it cannot pay.
