# Explore: the ignored axis only decides ties (measured)

2026-12-28, branch `fix/explore-endpoint-weights`, base `a1bb951` (v3.6.8).

## The problem

An Explore curve shows two axes and ignores the third. Each of its two endpoints is the best build on one shown axis, and small weights decide between builds that
tie there. Both small weights were `1e-4`. The objective counts 1,000 roubles as much as one point of ergonomics or 0.1 % of recoil, so the ignored axis often
outweighed the shown one:

- Price ignored: 10,000 roubles weighed as much as 1 % of recoil. M4A1 at 100 ergonomics came back with 69.5 recoil. 60.1 is possible.
- Recoil ignored: 1 % of recoil weighed as much as 10,000 roubles or 10 points of ergonomics.
- Ergonomics ignored: one point weighed as much as 1,000 roubles.

The steps between the endpoints had the same `1e-4` on the ignored axis. On ergonomics against recoil 6 of 136 steps (31 guns) gave up ergonomics, by up to one
point, for a lower price at the same recoil.

## The rule

`paretoExplorer.ts`: an endpoint has 1 on its own axis, `1e-4` on the other shown axis and `1e-8` on the ignored one. A step keeps its weights on the two shown axes
and has `1e-8` on the ignored one.

`1e-4` against `1e-8` means that 10 million roubles weigh as much as 0.1 % of recoil. The ignored axis still needs a weight: with 0 the solver returns any of the builds that tie
(M4A1 at the lowest recoil: 1,160,692 roubles instead of 1,125,399). At `1e-9` the solver missed some of those ties on M4A1.

The certificate covers `1e-5` of the score, as before. It covers the shown axes to 0.01 % of recoil or 0.1 points of ergonomics where they come second, and 100 roubles. It
does not cover the tie on the ignored axis. That tie rests on the native settings: the gap `mip_abs_gap` is `1e-9`, but `mip_feasibility_tolerance` is `1e-7`, so an integer
column may be `1e-7` off its integer. That can move a score by up to about `1.6e-7` (`precise-weight-tolerance.md`), as much as 16,000 roubles at the ignored weight. A smaller price
difference between tied builds is therefore usually settled, but not guaranteed.

## Fast needs the price term scaled

The Fast model writes the objective as a matrix row, where a price weight of `1e-8` is an entry of `1e-11`. HiGHS cannot resolve an entry of `1e-9` or less: MP-43-1C got
`feasible` instead of `optimal` and three steps without a build, and MP-133 (TrueErgo) and VPO-136 ran into the 60 s limit. Precise and Sweet Spot in Fast already read such an axis through a
column divided by a power of two (`chooseAxisScale`). Weighted requests in Fast now do the same (`specializeFast.ts`, `readThrough`). A request whose coefficients are all above
`1e-9` gets the same text as before, and only Explore sends smaller ones.

## Measurements

Live data of 2026-12-28, 175 guns, flea, trader level 4, no barters. Two guns have no build (AK-50, KS-23M). The best value comes from two other solves: the best on the first
axis alone, then the best on the second axis alone with the first held by a constraint.

**Endpoints, Precise, 173 guns.** Every endpoint is `certified_optimal` on both sides, and none changed on its own axis.

| ignored | endpoint | not the best before | after | median gain | ignored axis, median change |
| --- | --- | ---: | ---: | ---: | ---: |
| price | lowest recoil | 135 | 0 | 5 ergonomics | +45,215 roubles |
| price | highest ergonomics | 49 | 0 | 2.64 recoil | +58,996 roubles |
| recoil | lowest price | 70 | 0 | 1 ergonomics | +7.3 recoil |
| recoil | highest ergonomics | 77 | 0 | 20,747 roubles | +10.8 recoil |
| ergonomics | lowest recoil | 82 | 0 | 1,792 roubles | -5 ergonomics |
| ergonomics | lowest price | 0 | 0 | | |

**Endpoints, Fast.** 170 guns, 1,000 endpoints compared with the Precise best: 462 were worse before and 178 are now. All 178 are the best build of the Fast model, which installs one
copy of each part.

**The price of it.** With price ignored nothing holds the price down, except between ties. A price limit does:

| gun | highest ergonomics, before | after |
| --- | --- | --- |
| M4A1 | 100 / 69.50 recoil / 273,223 | 100 / 60.09 / 794,168 |
| ADAR 2-15 | 100 / 70.92 / 162,793 | 100 / 60.60 / 653,724 |
| M16A1 | 100 / 71.27 / 182,836 | 100 / 61.11 / 698,130 |
| Saiga-12K FA RL | 100 / 200.55 / 74,978 | 100 / 183.27 / 240,123 |
| HK 416A5 | 100 / 77.38 / 189,821 | 100 / 71.75 / 348,518 |

**Time.** Whole curves, before and after in the same process in alternating order, on a machine with other work. Every curve below is complete, except
one TrueErgo curve before the change (AK-105, 60 s limit). Every answer of a complete Precise curve is certified, before and after.

| request | curves | seconds, sum |
| --- | ---: | ---: |
| Precise, ergonomics against recoil | 21 | 115 -> 142 |
| Precise, ergonomics against price | 18 | 46 -> 42 |
| Precise, recoil against price | 17 | 37 -> 36 |
| Fast, ergonomics against recoil | 14 | 58 -> 64 |
| Fast, the other two | 25 | 45 -> 49 |
| Precise with TrueErgo, ergonomics against recoil, 6 of the largest guns, pool 3 | 6 | 245 -> 178 |

Ergonomics against recoil in Precise takes longer on the largest guns: with pool 3, one run each, M4A1 5.2 -> 8.5 s, ADAR 2-15 4.7 -> 6.4 s, AK-74M 6.8 -> 10.5 s. The curve now starts at the
true low endpoint (M4A1: 47.5 ergonomics instead of 28.3), so all its steps are at higher ergonomics. With the old weight on the steps and the new one on the endpoints it takes as
long. At the same grid values the step weight changes little: 136 steps, 54 -> 59 s.

No plain or Prevent Overswing point after the change is beaten on both shown axes by a point of the old curve. 71 of the old plain Precise and Fast points were beaten by a new one.

## TrueErgo

With TrueErgo the ergonomics weight counts TED, while the chart shows ergonomics. The "highest ergonomics" endpoint is therefore the build with the highest TED, as before. The order of
the small weights is the same as without it.

## Tests

- `tests/solver/exploreSweep.test.ts`: the six endpoints and a step on small worlds, Precise and Fast, and a Fast solve with a price weight of `1e-6` and `1e-8`.
- `tests/solver/exploreEndpoints.pinned.test.ts`: all six endpoints of six guns of the pinned capture against the two-solve best.
- `tests/runtime/requestDomainPin.test.ts`: its golden file keeps the old weights and is unchanged. The new weight is the third deliberate change in `withSweepChanges`: it affects 54 of 186
  runtime entries, all Explore solves, and nothing else in them differs.
