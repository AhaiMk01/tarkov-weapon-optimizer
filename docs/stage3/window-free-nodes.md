# TrueErgo and Prevent Overswing: weight nodes without weight rows (measured)

2026-12-27, branch `perf/window-free-nodes`, base `98fbfb3` (v3.6.5).

## The question

TrueErgo and Prevent Overswing subtract a penalty that grows with the total weight, `q(W) = max(0, 100 - 300 / W)`. A linear model cannot state it, so the
solver splits the weight range into nodes and replaces `q` by a straight line (a secant) on each. Until now a node also restricted the weight to its
interval, a node across 3 kg charged nothing, the search started from two roots split at 3 kg, and a split stayed 10 percent away from the ends.

A plain request needs one native solve, a TrueErgo request needed about seven. Can the nodes be fewer and cheaper with the same answers?

## The rule

1. **No weight rows on a secant node.** Outside its interval the secant lies on or above `q`, so a build from outside is charged too much, never too
   little. The node's optimum still bounds every build inside, and a build from outside that wins closes the node.
2. **One root.** A node across 3 kg charges `max(0, secant from 3 kg)`, which is exact below 3 kg.
3. **Split exactly at the weight of the build found**, unless it lies at an end of the interval or outside.
4. Nodes up to 3 kg, single weights and supplied lines keep their weight rows: there an outside build could be charged too little.

Precise and Fast share this. Proof: `docs/proofs/count-model.md` section 19. Code: `specializeFast.ts` (`emitStatistics`), `spatial.ts`, `search.ts`
(`splitInterval`), `solvePrecise.ts` (`rootInterval`). Decision record: the weight node amendment of ADR 0007.

A finding on the way: Fast's default tolerance hid the small price weight that breaks ties since v3.6.5. It is now capped at 1,000 roubles of price
(`fast-ted-tolerance.md`, last section).

## Measurements

Live data of 2026-12-27, the worker path in Node, flea, trader level 4, 60 s limit, pool 3. Each gun ran v3.6.5 and the branch one after the other in the
same process, in alternating order, two processes at a time. The machine (16 threads) was about half busy with other work, so each table also gives CPU
time, which such load moves less than wall time. One pass per row; the first row was run twice (wall 1.62 and 1.75 times faster).

**One build, Precise, the 23 guns above 3,000 edges** (sums in s). Every score is equal.

| request | wall v3.6.5 | wall branch | CPU v3.6.5 | CPU branch | slowest v3.6.5 | slowest branch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TrueErgo 33/34/33 | 32.1 | 19.8 | 66.6 | 38.1 | 4.9 | 2.1 |
| TrueErgo 60/40/0 | 54.3 | 35.6 | 99.6 | 60.5 | 5.0 | 2.6 |
| TrueErgo 100/0/0 | 246.8 | 24.9 | 329.8 | 34.0 | 60.1 (limit) | 3.1 |
| TrueErgo 1/98/1 | 32.8 | 20.2 | 51.9 | 30.0 | 3.1 | 2.2 |
| Prevent Overswing 33/34/33 | 23.2 | 12.0 | 37.7 | 18.4 | 4.3 | 3.2 |
| both, 10/80/10 | 51.3 | 21.0 | 94.7 | 36.6 | 19.5 | 3.6 |
| TrueErgo 33/34/33, armor penalty -20% | 36.3 | 21.8 | 71.3 | 42.3 | 5.1 | 2.4 |

**One build, Precise, all 175 guns** (what Auto runs up to 3,000 edges; includes the 23 above). Every status and score is equal, except that v3.6.5 stopped
at the limit on 3 guns.

| request | wall v3.6.5 | wall branch | CPU v3.6.5 | CPU branch | over 5 s v3.6.5 | over 5 s branch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TrueErgo 33/34/33 | 70.6 | 43.0 | 143.2 | 78.9 | 1 | 0 |
| TrueErgo 100/0/0 | 449.9 | 36.5 | 775.7 | 68.3 | 14 | 0 |
| Prevent Overswing 33/34/33 | 39.1 | 20.7 | 65.0 | 32.3 | 0 | 0 |

**One build, Fast, the 23 guns above 3,000 edges** (what Auto runs there).

| request | wall v3.6.5 | wall branch | CPU v3.6.5 | CPU branch | slowest v3.6.5 | slowest branch | builds |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| TrueErgo 33/34/33 | 20.3 | 11.1 | 23.7 | 13.4 | 2.3 | 1.3 | same scores and prices |
| TrueErgo 60/40/0 | 24.9 | 19.3 | 27.0 | 20.1 | 2.2 | 1.9 | 1 cheaper and better |
| TrueErgo 100/0/0 | 18.3 | 9.5 | 20.9 | 11.0 | 1.5 | 1.0 | 5 cheaper, 0 dearer |
| TrueErgo 1/98/1 | 10.6 | 6.0 | 13.1 | 7.1 | 1.3 | 0.7 | same scores and prices |
| Prevent Overswing 33/34/33 | 16.8 | 8.6 | 17.1 | 8.7 | 1.8 | 1.6 | same scores and prices |
| both, 10/80/10 | 19.8 | 10.5 | 22.9 | 11.6 | 4.0 | 2.7 | same scores and prices |
| TrueErgo 33/34/33, armor penalty -20% | 18.7 | 10.4 | 21.7 | 12.4 | 2.1 | 1.2 | same scores and prices |

Every branch build here has the certified best score of Precise. With v3.6.5 6 of the 161 did not.

**Explore curves, Precise, 10 steps, the guns above 3,000 edges** (a curve that stops at the limit counts as 60 s).

| curve | guns | wall v3.6.5 | wall branch | CPU v3.6.5 | CPU branch | incomplete v3.6.5 | incomplete branch | points v3.6.5 | points branch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TrueErgo, ergonomics against recoil | 23 | 874.5 | 498.8 | 1,644 | 942 | 2 | 0 | 209 | 213 |
| TrueErgo, ergonomics against price | 23 | 511.6 | 138.5 | 761 | 196 | 1 | 0 | 204 | 208 |
| TrueErgo, recoil against price | 20 | 519.4 | 304.3 | 1,021 | 561 | 3 | 0 | 200 | 209 |

Of the 654 steps both versions solved at the same grid value, 653 have the same score and 1 is better on the branch (v3.6.5 stopped there). No
curve got slower. The last row has 20 guns because the time given to that run ended there.

**Sweet Spot with TrueErgo, the guns above 3,000 edges.**

| mode | guns | wall v3.6.5 | wall branch | CPU v3.6.5 | CPU branch | slowest v3.6.5 | slowest branch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Precise | 23 | 159.5 | 81.7 | 303.2 | 145.4 | 34.5 | 9.8 |
| Fast | 23 | 112.2 | 61.0 | 113.8 | 62.4 | 14.8 | 4.7 |

The recommended build differs on some guns (price: Precise 7 cheaper and 4 dearer, Fast 13 cheaper and 3 dearer), and the scores cannot be compared. Sweet Spot
first solves each axis alone, and builds that tie on that axis set different worst values for the others. Which of them HiGHS returns has changed. With a
weight of 1e-4 on the other axes the old and the new nodes gave the same build on all 7 pairs that finished (prototype). The missing price tie-break in the
axis solves is an open defect of its own.

**What got slower.** Of the 847 single builds above, 21 took over 0.1 s longer and 5 over 0.5 s, the worst Model 1 from 1.2 to 1.9 s.

**Which part does what.** Measured on the prototype, Precise, 8 big guns, five requests: without the interval rows 43.2 to 35.6 s at the same number of nodes
(202 and 200), with the exact split as well 33.2 s and 180 nodes. The single root came on top (three Explore curves: 68.4 to 64.5 s, 164 to 133 nodes). On
the finished branch TrueErgo 33/34/33 takes 525 nodes on the 175 guns, v3.6.5 689. On 100/0/0 the gain is mostly the cost of a node: 3.8 s of CPU per node on
the 23 big guns with v3.6.5, 0.6 s on the branch. A TrueErgo request still needs about 3 to 5 nodes, a plain one needs one.

## The answers against an exhaustive listing

Equal scores between two versions do not show that both are right. So a second program listed every build of a request and compared.

- Production code, pinned data of October: 992 requests on 120 guns, whole guns and subsets of the parts of big guns, 143.9 million builds. 948 best builds
  equal the listed best, 44 requests are correctly empty, 0 wrong, 0 without a certificate.
- Every node bound was compared with the best listed build of its interval: 3,387 bounds, 0 below it.
- The check can see an error: with every secant raised by 0.02 points, 1,497 bounds fall below the best build. The final builds were still right then, so
  comparing final builds alone would have missed it.
- `tests/physical/windowFreeNodes.test.ts` repeats this on the oracle's worlds in every test run: 1,336 nodes, 79 of them won by a build from outside.
