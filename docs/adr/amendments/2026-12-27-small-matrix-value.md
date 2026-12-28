# Amendment: HiGHS keeps small coefficients

Status: **accepted (owner, 2026-12-27).** It amends the native frame of ADR 0013 section 4B and leaves decisions 5a and 5b as they are.

## Decision being recorded

- Every physical solve sets `small_matrix_value` to `1e-12`. HiGHS's default is `1e-9`.
- A solve is qualified only if HiGHS was run with that value, and only if no matrix entry it holds is at or below `1e-9`.

## Why

At the default, HiGHS 1.15.1 returns a wrong `Optimal` with a matching dual bound when the objective weights are very uneven. The seeds agree, so the second
opinion does not catch it, and Precise certified builds that were not optimal.

The second rule keeps what the default gave: a model with such a small entry never gets a proof.

## Where it lives

- Production: `NATIVE_SMALL_MATRIX_VALUE` (`src/solver/physical/nativeSolve.ts`), `NATIVE_FRAME` and `assessNativeResult` (`src/solver/physical/nativeProof.ts`).
- The LP writer is unchanged. It still treats `1e-9` as the limit an entry has to survive (`HIGHS_SMALL_MATRIX_VALUE`, `src/solver/physical/proof.ts`).
- Reference: unchanged. The oracle does not use HiGHS.
- Proof: `docs/proofs/count-model.md`, section 20. Measurement: `docs/stage3/dropped-cut-coefficients.md`.
