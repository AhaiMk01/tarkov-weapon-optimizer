# HiGHS: wrong optima at uneven objective weights (measured)

2026-12-27, branch `fix/sweet-spot-tie-break`, base `6aebead` (v3.6.6). Precise and Fast.

## The defect

With presolve off, HiGHS 1.15.1 can return `Optimal` with a value below the true maximum, and a dual bound equal to that value, when one objective weight
is far larger than another. A request for pure recoil sends such weights: 100 on recoil, 0.01 on price, 0.0001 on ergonomics.

- **Seeds agree on the wrong value.** On four failing texts the wrong value came back under 20, 20, 20 and 11 of 20 seeds. The second solve of decision 5a does
  not catch that, so Precise certified a build that was not optimal.
- **What a player saw.** Pure recoil with Prevent Overswing on AK-74M or AK-103 could return a build up to about 3,800 roubles dearer than another one with the
  same recoil, marked as proved optimal. v3.6.5 and v3.6.6 do this; before v3.6.5 price had no weight in that request.
- **Smallest case.** `frontend/tests/physical/solverDefects/dropped_cut_coefficient_wrong_optimal.lp`, 14 columns and 12 rows. The maximum is 1999.53776 by
  hand, and HiGHS returns 1999.4336 under every production seed.

## The change

Every physical solve now sets `small_matrix_value` to `1e-12`, the smallest value HiGHS accepts (`NATIVE_SMALL_MATRIX_VALUE`, `nativeSolve.ts`). The default is
`1e-9`.

The likely reason it helps: HiGHS also applies this threshold to rows it derives itself, so a cutting plane loses its price term and cuts off the better
build. This is inferred from the option's effect and from the models, which hold no entry near `1e-9`. It was not traced inside HiGHS.

Other settings were tried on the same texts, 20 seeds each. `1e-10` removes only part of the errors, `1e-11` all of them. Integrality tolerances of 1e-6, 1e-8 and
1e-9, a feasibility tolerance of 1e-7, heuristics, restarts and symmetry do not help. Presolve on does, and has false answers of its own.

## The proof gate

A lower threshold makes HiGHS keep model entries between `1e-12` and `1e-9`, and it cannot resolve them: with a recoil modifier just above `1e-12` it published
a bound of 0.5 where the optimum is 1. Before, such an entry was dropped and the readback check withheld the proof. `assessNativeResult` now withholds the proof
when the model HiGHS holds has an entry at or below `1e-9` (`HIGHS_SMALL_MATRIX_VALUE`), so the same requests are withheld as before. The game data has no such
entry: over all 175 guns, seven weightings, with and without TrueErgo, the smallest is 6e-6.

## Measurements

Live data of 2026-12-27, flea, trader level 4, solve pool of 3.

Recoil endpoint alone at uneven weights, plain, TrueErgo and Prevent Overswing, 414 solves in each column:

| | default | `1e-12` |
| --- | ---: | ---: |
| Precise, certified and wrong | 4 | 0 |
| Precise, not certified | 4 | 0 |
| Fast, below the best known by more than its tolerance | 12 | 0 |

The largest Fast errors were 5 % (Model 1) and 11 % (M4A1) of the score, both with TrueErgo. CPU time of the Precise solves changed by -3 % (plain), +5 % (TrueErgo) and
+4 % (Prevent Overswing).

Single builds at the default weights, the 23 guns above 3,000 candidate edges, seconds in sum:

| request | Precise before | Precise after | Fast before | Fast after |
| --- | ---: | ---: | ---: | ---: |
| TrueErgo | 23.5 | 22.0 | 15.3 | 14.7 |
| plain | 4.2 | 3.6 | 14.3 | 14.3 |
| Prevent Overswing | 7.8 | 7.7 | 8.7 | 8.3 |

Differences of this size are within the noise of the machine. The builds are the same.

## HiGHS 1.16.1

The build pinned since 2026-12-27 gives the right answer on the saved failing texts, eight seeds each, with the default `small_matrix_value` too
(`highs-1.16.1.md`). The option and the gate stay.

## What this says about the proof

Assumption A3 (`count-model.md` section 9.2) is that two agreeing solves are not wrong the same way. HiGHS broke it here on real requests. The option removes every case
found. It does not prove that none is left.

## Tests

- `frontend/tests/physical/solverDefects.test.ts`: the reduced case, under every production seed.
- `frontend/tests/physical/evidence.filtering.test.ts`: a coefficient swept from 1e-13 to 1e-6; at or below 1e-9 the proof is withheld, above it the optimum is certified.
- `frontend/tests/physical/nativeProof.test.ts`: an entry HiGHS drops, and one it keeps but cannot resolve.
