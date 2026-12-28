# HiGHS 1.15.1 to 1.16.1 (measured)

2026-12-27, branch `chore/highs-1.16.1`, base `3ccbcf5` (v3.6.7). Precise and Fast.

## Why

HiGHS 1.15.1 gives wrong answers on some of our models. We found them one at a time and guarded against each (decisions 5, 5a and 5b in `docs/stage2-plan.md`,
`dropped-cut-coefficients.md`). 1.16.1 fixes many errors in its MIP solver and presolve. The questions were whether it removes ours, and what it costs.

## What changed

- **The build.** `frontend/vendor/highs/build/build.sh` pins tag `v1.16.1`. The Emscripten version and our glue are unchanged. One CMake argument is new,
  `-DEMSCRIPTEN_SYSTEM_PROCESSOR=wasm32`: Emscripten calls its target `x86`, and HiGHS 1.16 then adds an SSE flag that Emscripten refuses. Two clean builds in
  two directories gave the same bytes.
- **The download.** The site asks for `highs.js` and `highs.wasm` with a part of their hash in the URL (`?v=`). `frontend/nginx.conf` (the Docker image)
  lets browsers keep `*.wasm` for a year. A returning visitor would have loaded the new site with the old file, the hash check would have refused it, and no
  solve would have run.
- **Nothing in the search.** Same options, second seed, relaxation rule, presolve off, `small_matrix_value`, proof gate.

## Known defects

37 saved model files of earlier defects and suspects (35 different models), eight seeds each, 296 solves per column. Wrong means a status or
value that contradicts the known optimum.

| options | 1.15.1 | 1.16.1 |
| --- | ---: | ---: |
| production | 0 | 0 |
| default `small_matrix_value` | 89 | 0 |
| presolve on | 16 | 0 |

In the reference gates (`countGates.differential.test.ts`, default size) solves that ended without a verdict went from 9 to 0. The two small models of
`countGates.nativeDefects.differential.test.ts`, one with `SolveError` and one with a false `Infeasible`, are solved right, and the tests now ask for that.

**One effect is left.** A column may sit 1e-7 off its integer, so a proved bound can be slightly low (decision 5b). For ledger case
`F04-near-cap-min-ergonomics-gap-2e-20` 1.16.1 returns 249.99999 instead of 250 under seed 83. The seeds production tries first give 250, so the case is now
certified. That is luck with the seeds and not a repair.

## Random campaigns on 1.16.1

The oracle solves each world exactly and production has to agree.

| campaign | worlds checked | native solves | failures |
| --- | ---: | ---: | ---: |
| ledger, count gates | 150 | 4,513 | 0 |
| seeded worlds, count gates (`COUNT_GATES_LONG=1`) | 1,126 | 104,629 | 0 |
| adversarial MOA, count gates (`COUNT_GATES_LONG=1`) | 558 | 16,282 | 0 |
| grouped slots on and off (`PRECISE_WORLDS=1500`) | 853 | not counted | 0 |
| occurrence model, all optimal builds (`LP_FUZZ_CASES=1500`, seed 500000) | 1,500 | not counted | 0 |

The seeded and the adversarial campaign also ran on 1.15.1 with today's code and the same worlds. Neither build failed; the guards had less to do on 1.16.1.

| both campaigns together | 1.15.1 | 1.16.1 |
| --- | ---: | ---: |
| solves without a verdict | 3 | 0 |
| two seeds that disagree on the bound | 1 | 0 |
| false `Infeasible` caught by the relaxation rule | 0 | 0 |
| answers 1e-7 off the true one (the tolerance of decision 5b) | 4 | 4 |

These worlds do not prove HiGHS right. Assumptions A1 and A3 of `docs/proofs/count-model.md` stay assumptions.

## Speed

Live data of 2026-12-27, flea, trader level 4. Both builds ran in the same process, one after the other for each gun, in alternating order. Seconds in sum. The same
build against itself gave a ratio of 1.00.

The 23 guns above 3,000 candidate edges, default weights:

| request | runs | 1.15.1 | 1.16.1 |
| --- | ---: | ---: | ---: |
| Precise, plain | 3 | 3.0 | 3.1 |
| Precise, Prevent Overswing | 3 | 7.2 | 7.4 |
| Precise, TrueErgo | 3 | 15.4 | 15.4 |
| Fast, plain | 3 | 9.1 | 9.0 |
| Fast, Prevent Overswing | 3 | 5.0 | 4.9 |
| Fast, TrueErgo | 3 | 9.5 | 10.1 |
| Precise Sweet Spot, plain | 1 | 21.7 | 22.0 |
| Precise Sweet Spot, Prevent Overswing | 1 | 25.2 | 25.7 |
| Precise Sweet Spot, TrueErgo | 2 | 65.1 | 64.8 |
| Fast Sweet Spot, plain | 1 | 30.4 | 28.5 |
| Fast Sweet Spot, Prevent Overswing | 1 | 33.5 | 30.5 |
| Fast Sweet Spot, TrueErgo | 1 | 87.1 | 79.9 |
| MOA floor | 1 | 23.6 | 21.6 |

The "Recoil" and "Ergo" buttons in Precise, three runs, differ in both directions: from 11.6 to 10.9 s (Recoil, Prevent Overswing) and from 4.4 to 6.0 s (Ergo, Prevent
Overswing).

Explore, Precise, one run. All 85 curves complete with both builds.

| curve | guns | 1.15.1 | 1.16.1 |
| --- | ---: | ---: | ---: |
| ignore price | 23 | 87.3 | 89.8 |
| ignore recoil | 23 | 44.0 | 40.7 |
| ignore ergonomics | 4 | 58.2 | 54.3 |
| TrueErgo, ignore price | 12 | 245.2 | 254.2 |
| TrueErgo, ignore recoil | 23 | 101.9 | 100.0 |

The 152 smaller guns, Precise, one run:

| request | 1.15.1 | 1.16.1 |
| --- | ---: | ---: |
| plain | 5.2 | 5.1 |
| Prevent Overswing | 9.7 | 9.4 |
| TrueErgo | 15.1 | 15.0 |
| Sweet Spot | 25.3 | 23.6 |
| Sweet Spot with TrueErgo (109 guns) | 113.4 | 103.1 |

So the speed is about the same. The rows with one run are too noisy to call the Sweet Spot gains real.

The compressed download grows from 1.22 MB to 1.42 MB (gzip).

## Answers

- **Single builds.** Every score is the same. Where the parts differ, ergonomics, recoil and price are equal.
- **Sweet Spot.** The recommendation changed in 11 of 331 Precise requests, all on smaller guns, and in 5 of 69 Fast ones. The price endpoint
  asks for the cheapest build and nothing else (`sweet-spot.md`, "Ties at the endpoints"). Several builds share that price, the two versions pick
  different ones, and the worst values of the table move with them. The best value of each axis never changed. Two of the Fast changes are within
  its tolerance.
- **Explore.** One point of the 85 curves differs, a tie at the same price.
- **MOA floor.** All 23 are proved. Four values differ, within the 0.02 the search stops at.

## When the pin changes again

Run the reference gates with `COUNT_GATES_LONG=1`, compare speed with both builds in one process, and solve the files in `frontend/tests/physical/solverDefects/`
with presolve on and with the default `small_matrix_value`. The production options hide a defect that comes back.
