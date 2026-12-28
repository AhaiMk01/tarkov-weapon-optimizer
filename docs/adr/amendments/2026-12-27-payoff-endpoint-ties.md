# Amendment: payoff endpoints settle ties by price

Status: **accepted (owner, 2026-12-27).** It amends the endpoint weights in ADR 0001 (Tier 2), ADR 0012 and ADR 0013 section 4D.

## Decision being recorded

- The ergonomics endpoint of a payoff table is solved with weights `(100, 1e-4, 1e-2)` and the recoil endpoint with `(1e-3, 100, 1e-1)`. Among builds that tie on
  the axis the cheapest wins, then the better one on the third axis.
- The price endpoint keeps `(0, 0, 100)` and may return any of the cheapest builds.
- The rule for admissible tables (ADR 0010 point 3, `INTERPRETATIONS.md` choice 17) does not change. It accepts any tied optimum per axis.

## Why

With zeros the endpoint returned any tied build, so the table and the recommended build followed the order of the parts. The same request on the same data could
recommend an M16A1 for 270,382 or 138,460 roubles. Single builds have settled ties by price since v3.6.5.

Settling the price endpoint too would make every table independent of the order. It also narrows the recoil range, and most recommendations on large guns then move
toward recoil, for about 7 percent more money. That is a change of what Sweet Spot means, so it is left out. A few tables (5 of 257 measured) still depend on the
order.

## Where it lives

- Production: `PAYOFF_WEIGHTS` (`src/solver/solver.ts`), `FAST_TED_PAYOFF_TOLERANCE` (`src/solver/physical/solveFast.ts`).
- Reference: unchanged.
- Proof: `docs/proofs/count-model.md`, section 21. Measurement: `docs/stage3/sweet-spot.md`, "Ties at the endpoints".
