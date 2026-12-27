# Explore under Auto is always Precise (measured)

2026-12-27, branch `perf/explore-auto-precise`, base `61f2c3e` (v3.6.4).

## The question

Auto solves a TrueErgo or Prevent Overswing request in Fast when the gun has more than 3,000 candidate edges (23 guns: the AK and M4 families). That
limit dates from 2026-10-12, when Precise took 12 to 53 s for one such build. Precise is faster since then (`precise-grouped-slots.md`), and Explore
curves on these guns often stopped at the 60 s limit in Fast. Does Precise do better on the same guns?

## Measurements

Live data of 2026-12-27, the worker path in Node, flea, trader level 4, 60 s limit. Each gun ran both modes one after the other in the same process, in
alternating order, three processes at a time, on a machine that also had other work. "Pool 3" is what a browser with 4 or more cores uses, "pool 1" is a
browser with 2 cores or fewer.

**One build, all 23 guns, pool 3** (sum of times in s):

| request | Fast | Precise | scores |
| --- | ---: | ---: | --- |
| TrueErgo 33/34/33 | 18.9 | 27.5 | equal |
| TrueErgo 60/40/0 | 27.6 | 40.4 | equal |
| TrueErgo 100/0/0 | 7.6 | 11.7 | equal |
| Prevent Overswing 33/34/33 | 8.6 | 11.9 | equal |
| TrueErgo Sweet Spot | 129.9 | 116.2 | not compared (each mode has its own payoff table) |

**Explore curves** (sum of times in s; a curve that stops at the limit counts as 60 s):

| curve | pool | guns | time Fast | time Precise | incomplete Fast | incomplete Precise | points Fast | points Precise |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TrueErgo, ergonomics against recoil | 3 | 23 | 1,150 | 880 | 9 | 1 | 176 | 208 |
| TrueErgo, recoil against price | 3 | 8 | 280 | 216 | 2 | 2 | 69 | 74 |
| TrueErgo, ergonomics against price | 3 | 8 | 277 | 184 | 2 | 1 | 58 | 68 |
| Prevent Overswing, ergonomics against recoil | 3 | 8 | 132 | 74 | 0 | 0 | 71 | 70 |
| Prevent Overswing, recoil against price | 3 | 8 | 146 | 90 | 0 | 0 | 81 | 81 |
| TrueErgo, ergonomics against recoil | 1 | 8 | 456 | 467 | 5 | 5 | 50 | 54 |
| TrueErgo, recoil against price | 1 | 8 | 237 | 245 | 2 | 2 | 69 | 70 |
| TrueErgo, ergonomics against price | 1 | 8 | 238 | 237 | 2 | 1 | 58 | 67 |

- On the steps that both modes solved at the same grid value with pool 3, Fast never had the better score. On ergonomics against recoil Precise had the
  better score on 56 of 147 steps, by up to 10.8.
- Some curves get slower: on ergonomics against recoil 5 of 23 guns, the worst AKS-74 from 24.5 to 42.1 s.
- A complete curve can have one point less or more, because a step that finds a better build can jump over the next grid value.

## The rule

`resolveExplorePreciseFlag` (`precisionMode.ts`): an Explore curve runs Precise unless Fast is asked for. One build keeps the 3,000-edge limit, because Fast
gives the same scores there in less time.
