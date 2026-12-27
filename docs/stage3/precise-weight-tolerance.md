# Precise: the default tolerance follows the weights (measured)

2026-12-27, branch `fix/tolerance-follows-weights`, base `f9af6da` (v3.6.2). Owner decision of the same day. Fast and Explore are unchanged. Proof:
`docs/proofs/count-model.md` section 18.

## The problem

Precise certifies a build when its exact score is within the tolerance `tau` of the proved upper bound. `tau` was `1e-5` for every request, in score units.
The score is `(e / 10) fE - r fR - (p / 1000) fP`, and the weights are not normalized, so a score at weight 100 is 100 times the score at weight 1.

HiGHS accepts an integer column that is up to `1e-7` off its integer (owner decision 5b). On FN SCAR-H the summed recoil axis then reads -597.00000013 for
a build whose exact value is -597. The bound is the recoil weight times that slack too high. At weight 100 this is `1.3e-5`, more than `1e-5`, so a build
that is the optimum came back as `feasible` with "Required proof prerequisite unavailable".

A payoff table solves each axis at weight 100, so the same slack made its recoil endpoint fail. A Precise Sweet Spot request for these guns returned no
build at all, whatever its own weights.

Tightening the native integrality tolerance is not an option: at `1e-9` HiGHS returned wrong optima (decision 5b).

## The rule

`resolvePreciseTolerance` (`solvePrecise.ts`):

```text
objectiveTolerance given (finite, not negative)  -> used as given
Tchebycheff (the final Sweet Spot solve)         -> 1e-5
otherwise                                        -> max(1e-5, 2e-7 x the largest weight)
```

- Nothing changes while every weight is at most 50. At 100, the largest value the UI allows, `tau` is `2e-5`.
- `2e-7` per unit is 1.26 times the largest slack measured below (`1.58e-7`, live data). It is an allowance, not a proved bound: a larger slack would withhold
  a certificate again, never issue a wrong one.
- The Tchebycheff score is divided by the weight sum, so the weight does not scale its error.
- Explore sets an explicit `1e-5` on every target, whose weights are at most 1. Fast keeps `resolveFastTolerance`.
- The endpoint cache files a payoff table under the tolerance its endpoints were certified with (`PRECISE_PAYOFF_TOLERANCE`, `2e-5`).

A certificate at weight 100 now says "within `2e-5` of the optimum". That is `2e-7` of an ergonomics point or `2e-10` of recoil modifier.

## Measurement

Pinned snapshot, 172 guns, flea on, trader level 4, no barter, Precise. "Before" is the v3.6.2 default.

Plain requests, eight weight sets (33/34/33, 0/100/0, 100/0/0, 0/0/100, 48/48/2, 20/70/10, 70/20/10, 1/98/1), 1,376 requests:

| | Before | After |
| --- | --- | --- |
| `optimal` | 1,352 | 1,360 |
| `feasible` | 8 | 0 |
| `infeasible` | 16 | 16 |

The 8 are two variants of Mk 16, two of Mk 17, and X-17, at 0/100/0 and 1/98/1. Their gaps run from `1.27e-5` to `1.34e-5`. Every score is the same double
before and after.

Sweet Spot without TrueErgo, 344 requests (33/34/33 and 1/98/1). The same five guns returned `incomplete` with no build under both weight sets, and are now
`optimal`. The other 334 requests have the same status, score, parts and payoff table.

TrueErgo, 516 requests (1/98/1, 0/100/0 and 100/0/0) with a 20 s limit and 10 processes at once. Twelve ran into the limit before and are now `optimal`:
the five guns under both weight sets with a recoil weight, and two variants of HK 416A5 at 0/100/0. The search could not close a gap that came from the slack
and split until the time was gone. For ten of them the score is the same; for the two Mk 16 at 1/98/1 it is 0.19 higher, because the first run had
not finished. The other 504 have the same status, score and parts. The summed time at 0/100/0 went from 174 s to 37 s.

Sweet Spot with TrueErgo, 41 guns at 33/34/33 with the same limit: every payoff table and every returned build is the same. Four guns hit
the limit on both sides. M4A1 took 17.8 s before and hit the 20 s limit after; with a 90 s limit both sides are `optimal` with the same score and node
count.

Live data of 2026-12-27 (175 guns, regular and pve), new default only. Plain requests: six weight sets (0/100/0, 1/98/1, 100/100/100, 100/100/0, 100/0/0,
33/34/33) under four settings (regular and pve with flea and trader level 4, regular with barters, regular without flea at trader level 2), 4,200 requests:
none withheld. The largest slack is `1.58e-7` per unit of weight, on Mk 16 in pve, more than the `1.34e-7` of the snapshot. TrueErgo: 764 requests, no gap
above the rule; two stopped at the 15 s limit of the script.

## Tests

`tests/physical/preciseTolerance.test.ts` checks the rule, the exceptions, and a solve whose dual bound is raised by `1.58e-7` per unit of weight: certified at
weight 100 by default, withheld at an explicit `1e-5`, and withheld again when the bound is raised past the rule. On the pinned capture the five guns are
certified at 0/100/0 and their Sweet Spot returns a build.
