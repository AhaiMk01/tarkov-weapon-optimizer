# Amendment: the default Precise tolerance follows the weights

Status: **accepted (owner, 2026-12-27).** It amends ADR 0004 section 2 (the default `1e-5` tolerance) and leaves every other decision of that ADR as it is.

## Decision being recorded

- A weighted Precise request without a requested tolerance is certified within `max(1e-5, 2e-7 x its largest weight)`. The weights are the resolved ones: a
  missing weight is its default, a negative one is 0.
- A requested tolerance is still used as given.
- The final Sweet Spot solve (Tchebycheff) keeps `1e-5`, because its score is divided by the weight sum. Its payoff endpoints are weighted solves at weight
  100, so they get `2e-5`.
- Explore and Fast keep their tolerances.

## Why

The native integrality tolerance (`1e-7`, owner decision 5b) raises a proved bound in proportion to the weight. At a weight near 100 that passed `1e-5` on five
guns. An optimal build was reported as `feasible`, and a Precise Sweet Spot request returned no build.

## Where it lives

- Production: `resolvePreciseTolerance` (`src/solver/physical/solvePrecise.ts`), read by the solver, the response metadata (`solver.ts`) and the pre-model
  envelopes (`workerRuntime.ts`). The endpoint cache uses `PRECISE_PAYOFF_TOLERANCE` (`solver.ts`).
- Reference: unchanged. The oracle has no tolerance, and the ledger cases carry their own.
- Proof: `docs/proofs/count-model.md`, section 18. Measurement: `docs/stage3/precise-weight-tolerance.md`.
