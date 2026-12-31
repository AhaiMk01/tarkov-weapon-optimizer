# GLOSSARY

Canonical terminology for the Tarkov Weapon Mod Optimizer domain model.

### Physical Slot
A physical attachment point in a concrete weapon build, uniquely identified as an instance-qualified tuple `(parentInstanceId, templateSlotId)`. Each physical slot instance holds at most one installed item at any given time. Distinct from template-level `slot.id`, which defines slot attributes on an item template.

### Multi-Copy Placement
The physical installation of multiple identical item IDs into distinct physical slots on the same weapon (e.g. dual AK-74 bakelite pistol grips on a PKP/PKM with PT-2 stock, dual KAC URX rail panels, or multiple identical flashlights). Statistics are additive across all occupied placement instances.

### Branch Acyclicity (Explicit Domain Restriction)
An explicit domain boundary stating that an item template cannot appear more than once along any single directed parent-to-child path from weapon root to leaf ($A \notin \text{Ancestors}(s)$). Prunes recursive compatibility loops during tree expansion, mathematically bounding the instance universe to a finite size while preserving independent multi-copy placements on parallel branches.

### Instance-Coupled Occupancy
The LP constraint coupling child slot occupancy directly to its parent instance variable: $\sum_{v \in \text{Allowed}(s)} x_v \le x_u$ for optional slots, and $\sum_{v \in \text{Allowed}(s)} x_v = x_u$ for required mod slots, where variables in $\text{Allowed}(s)$ carry occurrence-specific instance identity $v = (i, s)$.

### Slot-Occupancy Conflict
A physical interference constraint (`conflicting_slot_ids`) where installing an item blocks the physical occupancy of every physical slot instance $s_{\text{target}}$ on the weapon matching that template slot ID ($x_u + \text{occupancy}(s_{\text{target}}) \le 1$), as opposed to a global pairwise item ban that would falsely forbid using the item in other non-conflicting slots.

### Instance Tree Manifest
A build export and validation structure (`slot_pairs`) where each connection explicitly identifies `{ parentInstanceId, slotId, childInstanceId, itemId }`. Maintains a strict 1-to-1 bijection where each selected `ItemDetail` record carries a unique `instanceId` referenced exactly once as a manifest `childInstanceId`.

### Physical Certificate
The public proof label on a solve response. A deadline, a native `Optimal` status, or the presence of a MOA constraint does not assign it by itself. Provisional MOA results describe the adopted software model, not attested game-engine truth.
- `certified_optimal`: Precise, MOA-independent, qualified optimum, clean validation, the Issue #36 domain gates, and a proof under a named Proof Authority: a justified global gap within tolerance from the native trusted-bound surface, or a complete Frontier Closure with a gap of exactly 0. Fast and MOA-dependent requests never receive it.
- `approximate_optimal`: A qualified model optimum only: a Fast optimum, or a precise optimum on a MOA-dependent request. A feasible incumbent is never promoted to this status.
- `feasible`: A verified incumbent without a completed qualified proof, including a limit or a withheld prerequisite. The witness and justified bounds are retained.
- `certified_infeasible`: Precise, MOA-independent, proved empty feasible set under Issue #36, by the native proof or by a complete Frontier Closure in which no label meets the request. Fast infeasibility and provisional-MOA infeasibility do not receive it.
- `none`: No verified build is published. A rejected later candidate does not erase an earlier witness or completed proof. Provisional-MOA infeasibility retains only its internal model proof.

A completed qualified optimum or infeasibility is not downgraded by a later deadline or cancellation. Hard client termination and native runtime failure use their operation error and snapshot contracts, not a forced `feasible` response. MOA-floor and Explore use their own outcome enums. Fast and MOA-dependent requests keep both qualifiers.

### Proof Authority
What a certificate rests on (`proof_authority`, ADR 0014). Every certified answer names one, and no other answer does. An authority is never relabelled as the other.
- `native_two_seed`: the Precise MILP. HiGHS solved the model with two seeds, and a third on disagreement. No build beats the published one by more than the tolerance.
- `frontier_dp_closure`: the Frontier DP. The gap is exactly 0. Both bounds are the exact score of the published build, and there is no tolerance.

### Frontier DP
The dynamic program over partial builds that answers an eligible Precise request before the Precise MILP is asked. A **label** is one partial build it keeps: raw ergonomics, weight, cost, and the rules still open. A label is dropped only when another one is at least as good for every completion.

### Frontier Closure
A Frontier DP run that finished, so every legal build is covered by a kept label. A run stopped by a limit, a deadline or a cancel is not a closure. It publishes no certificate, no bound and no best build so far, and the Precise MILP takes the request. Player text about a result never says "frontier", "closure", "label" or "DP". Explore uses "frontier" only for the Pareto frontier.

### Search Completion
Whether execution finished the model search, independently of whether its result is trusted or physically authoritative. A completed Fast-model empty result is completed search, not a physical infeasibility certificate. Validation/proof withholding does not turn completed execution into a timeout; unfinished spatial work is not completed merely because one native sub-solve finished.

### Binary Placement Invariant
The definitive architectural invariant establishing that physical placement variables $p_{i,s}$ in the repaired precise model are formulated strictly as binary decision variables ($p_{i,s} \in \{0, 1\}$). Continuous placement relaxations ($p_{i,s} \in [0, 1]$) with post-solve matching reconstruction are not admitted due to lifting failures on declared-domain physical conflict graphs (where fractional solutions have zero integer witnesses, violating Gate A).

### Three-Tier Model Preparation
The architectural partitioning of solver model preparation into three ownership and lifetime scopes; it does not promise a fixed heap bound or immediate garbage collection:
- **Tier 1 (Session-Scoped `PhysicalWeaponBlueprint`)**: Immutable physical weapon blueprint and standalone structural bounds $[W_{\text{phys\_min}}, W_{\text{phys\_max}}]$ and raw $[E_{\text{raw\_min}}, E_{\text{raw\_max}}]$ evaluated directly without LP serialization, cached per worker session pinned to `dataGenerationId`.
- **Tier 2 (Subproblem-Scoped `PreparedSubproblemDomain`)**: Pre-compiled constraint body and acquisition state (market access, stash stock, inclusions/exclusions, hard caps, two-stage ergo clamping), scoped per distinct subproblem domain and reused in-memory across internal solves with identical constraints (including 3 payoff solves and spatial B&B nodes), with zero new cache tiers.
- **Tier 3 (Ephemeral `SpecializedLP`)**: Per-node specialization of the existing endpoint weights `[100, 0, 0]`, `[0, 100, 0]`, and `[0, 0, 100]`, which produce $10 \cdot fE$, $-100 \cdot fR$, and $-0.1 \cdot fP$, plus small weights that settle the ties of the first two. Unit-axis objectives are not substituted. Spatial weight bounds and outward secant rows are included. Assembly under $0.5\text{ ms}$, and direct bounds under $1\text{ ms}$, are engineering targets, not acceptance evidence.

### Invalidation Ledger
The normative domain-identity ledger from the accepted preparation contract. It is not a fixed count of parameters. It includes loaded generation and lookup identity, snapshot, weapon, preparation, formulation, normalization, and model-authority versions, canonical trader levels, flea, barter, dogtag exclusion, player level, legal offers, the full owned multiset, item and category filters with group structure, budget and physical caps, equipment modifier, axis meaning, bounds mode, requested and resolved precision, stable occurrence and edge masks, and every other input preparation consumes. Time limit, node limit, and certificate tolerance are request and proof controls, not domain identity. A hash alone does not authorize reuse.

### Request Domain
The request fields that say what is asked of the model: the weapon, the hard constraints and caps, the item and category filters, the model flags (TrueErgo, Prevent Overswing, equipment modifier, loaded round) and the acquisition settings (trader levels, flea, barter, dogtags, player level). Listed once in `frontend/src/solver/domainFields.ts`. The solve parameters (`SolveParams`), the Explore base parameters, the MOA-floor witness scope and the domain part of the reuse key are all derived from that table, so a request option is added there once. Not in it: the objective (weights, Tchebycheff), the model options (precision, repeated parts), the stash and the time limit. The wire type `OptimizeRequest` stays the contract, and the compiler fails if it and the table drift.

### Loaded Gun
A request with a round (`loaded_round`) asks about the gun as it is used: every magazine that takes the round is full, the chambers are full, and a gun that has a magazine must have one that takes the round. A chamber counts only where it holds a round besides the magazine: not on a cylinder and not on an open-bolt gun. The round is only a weight; it is never bought, placed or listed. See `docs/adr/amendments/2026-12-31-loaded-gun-weight.md`.

### Endpoint Domain Projection Key
A versioned projection of the normalized request permitting only authorized preference changes, with the complete acquisition, feasibility, model and numerical identity retained. Distinct from full telemetry identity and from the request-independent physical-bounds identity. Only a qualified precise, MOA-independent `certified_optimal` endpoint proof can be reused, and only when its retained evidence satisfies the current frame and tolerance. Fast, limit and provisional-MOA results do not enter this cache.

### Independent Physical Oracle
A decoupled brute-force combinatorial tree enumerator evaluating physical non-linear equations in exact rational arithmetic ($\mathbb{Q}$) with direct IEEE binary64 input decoding within the versioned adopted software domain. Its own test-side reader consumes pinned unpruned source JSON, not production `ItemLookup`, compatibility/pruning extraction, scoring or the production validator; an independently constructed reference lookup is permitted. A normalized snapshot alone does not establish raw upstream provenance. Evaluates normative weighted scoring ($(e/10)fE - r \cdot fR - (p/1000)fP$) and un-clamped augmented Tchebycheff ($0.01(c_e fE - c_r fR - c_p fP) - \max(d_a)$), establishing complete feasibility, exact optimal scores and infeasibility for each enumerated finite fixture under the accepted provisional-MOA authority fence. Domain-wide equivalence needs its separate proof.

### Behavioral Regression Matrix
The canonical 14-family case ledger, including its required subcases, not 14 files or a source-count assertion. Each case records prerequisites, source or request, feasible-set or score expectation, and qualified outcome. Deliberately invalid fixtures must be rejected. Zero validation errors applies to builds claimed valid, not to those negative fixtures. Numerical, TED, and MOA boundary families belong to the correctness-cutover proof; they are not deferred until after that cutover is adopted.

### Model Reduction Equivalence Gates
Gates A, B, and C compare an exact reduction with an already oracle-correct baseline. Gate A equates selected-build projections, Gate B preserves the exact optimum and every maximizing projection and tie, and Gate C preserves infeasibility. The comparative decision is the full Issue #37 contract, not a fourth abbreviated mathematics gate. A BCa lower bound greater than 1 is Gate 2 `FAIL` even when rate and tail do not regress. An upper bound of exactly 0.95 is not Gate 3 `PASS`. A degenerate or zero-variance interval is `INCONCLUSIVE`. A rejected or inconclusive reduction leaves the correct baseline in place and does not restore the legacy model.

### Three-Tier Verification Hierarchy
The authority ordering: an independent raw-source reader, exhaustive finite-fixture oracle and separate reference validator; the frontend implementation and upgraded production validator checked against those references; and differential Python/CP-SAT evidence on reconciled subproblems. Production transformations are not their own independent oracle.

### Correctness-First Adoption Sequence
The executable Issue #40 sequence. Private commits may be incomplete. No intermediate public contract is adopted, and parent acceptance of the plan is not implementation proof.
1. Independent oracle, source fixtures, and validator expectations, including required rejection of invalid fixtures. The legacy solver is not required to pass the ledger first.
2. One private correctness cutover: model, native trusted bounds, deadline and cancellation, response metadata, decoder, worker, client, UI, benchmarks, and the minimal preparation seam.
3. Proof of that whole cutover, including numerical, TED, and MOA families and browser smoke, before any public adoption.
4. Freeze the proved unreduced model, then optionally evaluate equivalent reductions under Gates A–C and the full comparative contract. Non-adoption keeps that baseline.

### Zero-Shim Migration Policy
Every consumer of a changed public contract migrates in the selected single correctness cutover; incomplete private development is not public adoption. No shim, obsolete alias or unqualified fallback survives. Preset supply preserves source `containsItems[].count`, not merely repeated entries or template presence. Parent-instance coupling, quantity-sensitive readers and independent source checks remain part of the contract.

### Model-Relative MOA Floor
The provisional software-model minimum MOA for the complete request domain, not an attested game-physical minimum. `model_proved` carries a verified achievable upper bound and a qualified lower bound within the declared bracket tolerance. `model_witnessed` carries only the best verified achievable upper bound so far and must not be labeled a proved minimum; `unresolved` has no witness; `model_infeasible` is qualified Precise seed-model emptiness. A lower bracket can be discovered by infeasible threshold queries without an analytic formula. Missing an initial lower bound is not a reason to skip the search.

### Model Qualification
`exact` means the precise placement model. `approximate` means the relaxed Fast model. A Fast qualified optimum is `optimal` with `physical_certificate: 'approximate_optimal'`. A precise MOA-dependent qualified optimum keeps `model_qualification: 'exact'` and `moa_qualification: 'provisional_model'`, and its public certificate is `approximate_optimal`, not `certified_optimal`. Fast and MOA-dependent requests preserve both qualifiers.

### Strict Infeasibility Gating
An authoritative physical lower bound advances only from a precise infeasibility proof that meets the Issue #36 domain gates. A MOA-floor search may advance its model-relative `proved_lower_bound` from provisional-model infeasibility, and that value must not be published as a physical floor. Unresolved outcomes, including timeouts, cancellation, runtime errors, and Fast-model infeasibility, do not advance either bound. A completed proof is retained if the deadline arrives later.

### Single Request Deadline Clock
A unified request-level deadline clock normalized across browser contexts using global monotonic epoch milliseconds ($\text{epoch} = \text{performance.timeOrigin} + \text{performance.now}()$, defaulting to 60,000 ms if omitted). Enforces strict $\text{remaining\_ms} \le 0$ guards before every stage and after cancellation yields, propagates remaining time to sub-operations, bypasses the dispatch chain for out-of-band cancellation, and yields to the event loop between sub-solves.

### Objective Axes & Shared Scaling
The linear objective coordinate system defined in `lpBuilder.ts` and `trueErgo.ts`:
- `ERGO_SCALE = 10` ($fE = \text{ergonomics/TED} \times 10$)
- `SCALE = 1000` ($fR = \text{summed recoil modifier} \times 1000$)
- $fP = \text{objective purchase cost in rubles}$
- Augmented Tchebycheff: $\text{score} = 0.01 \cdot (c_e fE - c_r fR - c_p fP) - \text{maxDeviation}$, where $\text{maxDeviation} = \max_{a \in \text{active}} d_a$ (or 0 if empty), without outer zero clamp, preserving directional bonuses and handling all-zero weights without NaN.
All objective values, bounds, and tolerances are expressed strictly in these shared units.

### Global Spatial Upper Bound
The request-wide objective upper bound is the maximum of the verified incumbent and all live or tolerance-fathomed node bounds in the same objective frame. A bound may be qualified native or proved analytic. An unknown retained/frontier bound stays unknown (`null` in transport); a finite sibling or primal value does not hide it. Rejected later decoding preserves prior verified witnesses and completed proofs.

### Witness Build
A complete physical weapon build record backing an achieved MOA value (`hi`), carrying an instance-qualified attachment manifest, occurrence-aware `ItemDetail[]`, and configuration scope for independent verification. Bisection requires a finite, mathematically justified lower bound $\text{lo}$ before proceeding.

### Outward Ceiling Rounding
The outward-safe floor function `outwardSafeCeil(hi, decimals)` evaluated on the precision-dependent safe representation domain ($\text{MAX\_SAFE\_WITNESS}(\text{decimals}) = (\text{Number.MAX\_SAFE\_INTEGER} - 10) / 10^{\text{decimals}}$ for $\text{decimals} \in \{1, 2, 3, 4\}$). Enforces strict integer precision validation, postcondition $\text{display\_floor} \ge hi$, and withholds rounding (returning `null`) on unsupported representation states or overflow, preserving raw witness $hi$. Paired with an outward UI submission contract requiring outward ceiling snapping on offset grids ($origin + \lceil \frac{hi - origin}{\Delta} \rceil \Delta$) and pre-submission guards.

### Signed-Accuracy Big-M Bound
The exact Big-M row $\frac{c_b}{100} A(x) - M_b x_b \ge c_b - L - M_b$ (where $c_b = \text{coi}_b \cdot K, L = \text{maxMOA}$) with $M_b = \max(0, \text{MOA}_b^{\max} - L)$ and $\text{MOA}_b^{\max} = c_b (1 - A_{\min} / 100)$, paired with nonconstant fallback row $\frac{c_{\text{base}}}{100} A(x) + M_{\text{fb}} \sum_{b} x_b \ge c_{\text{base}} - L$ (and unconditional $\frac{c_{\text{base}}}{100} A(x) \ge c_{\text{base}} - L$ when no positive replacement barrels exist). $A_{\min} = \sum_{s \in \text{Slots}} \min(0, \min_{i \in \text{Allowed}(s)} \text{acc}_i)$ is derived by summing worst-case negative accuracy modifiers across reachable physical slot instances as a conservative lower bound.

### Ergonomics Clamp Specialization
The same two-stage rule, `min(100, max(0, source))`, restricted to the source's proved range in unscaled ergonomics points. Raw ergonomics is clamped first, then the nonnegative equipment factor is applied and the result is clamped again before TED is calculated.

### Enclosing Clamp Segments
Segments of the same clamp graph that can extend beyond the source's proved range without changing its permitted values or outputs. Their continuous convex hull can be wider than the hull of the original segments, but their integer selection preserves every feasible build and optimizing tie.

### Weight Node
One closed weight interval $[W_1, W_2]$ of the spatial search. Its model bounds the best build in the interval. It charges the chord of the weight penalty $q(W)$ from $\max(W_1, 3\text{ kg})$ to $W_2$, never less than zero, which under-estimates $q$ inside the interval and never under-estimates it outside. So the model does not restrict the weight, and a build from outside that wins it settles the node. Nodes up to 3 kg and single weights use $q$ itself and do restrict the weight. (Until 2026-12-27 every node restricted the weight and the root was split at 3 kg, the "3 kg Root Split Invariant".)

### Outward Boundary Safety Pad & Objective Upper Bound Correction
An algorithmic row construction error bound $\delta_{\text{computed}}(k)$ derived through the complete expression DAG (incorporating the three-operation $\gamma_3$ bound for $\text{MOA}^{\max} = c_b(1 - A_{\min}/100)$ and directly accommodating fractional inputs like 15.5 g mounts without integer rounding) and dynamically gated against outward continuous allowances ($\epsilon_{\text{row}}(k) \ge \delta_{\text{computed}}(k)$). Paired with node-specific downward secant shifts ($s_{\text{outward}}(W) = \tilde{s}(W) - \Delta_{\text{secant\_node}}$) and linear/scalarized objective error corrections over absolute variable domains $B_j = \max(|lower_j|, |upper_j|)$ with outward rounding $\mathbf{UB_{\text{valid}} = \text{nextUp}(UB_{\text{native}} + \Delta_{\text{obj}})}$, mathematically proving that the represented LP is a strict outer relaxation of the physical model and that its dual bound is a strict upper bound on the true physical objective.

### Exact Purchase Deficit
The normative non-negative integer quantity equality $d_i = \max(0, \text{installed}_i - \text{owned}_i - \text{selectedPresetSupply}_i)$ governing out-of-pocket wallet expenditure, objective price axes ($fP$), price reconstruction, shopping list generation, and independent build validation across all objective weightings. Enforced via an unperturbed epigraph-projection and minimal-surrogate lifting contract ($u_i \ge d_i, u_i \ge 0$) preserving budget monotonicity ($\text{spend}^* \le \text{spend}^{\text{LP}}$), objective score non-decrease ($\text{score}^* \ge \text{score}^{\text{LP}}$), and unperturbed native dual bounds without artificial penalties.

### Purchase Variable Reduction
An optional exact elimination or substitution of purchase bookkeeping. The presence substitution requires proved total physical capacity at most one, no preset or owned offset and an exact presence/occurrence linking invariant. Fully-owned elimination requires stock dominating proved capacity. Both require equivalence and comparative adoption gates; neither removes unavailable-item supply caps or belongs implicitly in the unreduced correctness baseline.

### Recoil Cap Collapse
The analytical reduction where simultaneous hard vertical and sum recoil caps collapse into a single stricter linear bound $\text{mod} \le \min(\frac{Cap_V}{naked_V} - 1, \frac{Cap_{\text{Sum}}}{naked_V + naked_H} - 1)$ with positive denominator validation, omitting the looser redundant bound. If `recoil_def` is removed, the multi-copy recoil expression is directly inlined into all surviving constraints.

### Bound Provenance
The explicit tracking of bound derivation sources: distinguishing tight physical domain extrema tagged `provenance: 'structural_dag'` (used in search queues and bisection) from padded Big-M formulation constants (restricted strictly to LP constraint coefficients), validated by the standing invalidation conventions (ADR 0001 / Issue #22).

### Curve Status
The classification of a Pareto frontier sweep response (`ExploreResponse`):
- `complete`: Every requested target in a nonempty schedule has a verified build or qualified physical infeasibility proof, with at least one verified build.
- `partial`: An unfinished schedule with at least one verified build and an unresolved, errored or unlaunched target.
- `infeasible`: Every requested target has precise, MOA-independent `certified_infeasible` proof under the declared-domain gates.
- `invalid`: No verified build with unresolved/error targets, or rejected input/schedule. Fast and provisional-model infeasibility are unresolved coverage, not physical infeasibility.

A late cancellation does not downgrade a finished schedule. Unlaunched targets count as unresolved; cancellation rows apply only when work was stopped. Discrete completion is not a continuous Pareto proof.

### Weapon MOA Semantics
The pinned provisional software-model convention, not an attested in-game accuracy law:
$$\text{MOA} = \text{effectiveCOI} \times \left(1 - \frac{\sum_i \text{accuracyModifier}_i}{100}\right) \times \frac{100}{2.9089}.$$
Modifiers are additive per installed occurrence. Full weapon/barrel condition is a provisional convention; model uncertainty is distinct from numerical representation error.

### Barrel Replacement COI
The adopted provisional rule that a positive installed barrel COI replaces intrinsic receiver COI; absent, missing or nonpositive replacement values use the intrinsic fallback. Calibration examples are consistency evidence, not game-engine attestation.

### Display-Bin Mapping Rule
A comparison of prediction intervals with an explicit provisional display convention. Disjoint display bins can discriminate candidate formulas; overlapping bins or a matching display value do not prove one family correct. Client rounding remains unattested unless supported by authoritative evidence.

### Four-Quadrant MOA Calibration Gate
The empirical evidence protocol across candidate formula families (Linear Subtractive, Divisor, Multiplicative Compound). Recognizes display rounding limits and requires client decompilation or high-divergence measurements exceeding display rounding intervals.

### Radian-to-MOA Conversion Factor
The declared rational software-model constant $K=100/2.9089=1000000/29089$. The historical interval $[34.3,34.3775]$ is an arbitrary software comparison envelope, not a physical uncertainty bound.

### Statistical Acceptance Protocol
The ordered comparative decision from the full Issue #37 contract, including planned denominators, independent workers, versioned request identity, artifact digests, paired blocks, and degeneracy handling. This entry does not replace that contract.
- **Gate 1 (Hard Fail)**: Any physical validation failure on a build claimed valid, or an Issue #36 oracle or domain violation, is `FAIL` before speed is considered. A required negative-fixture rejection is not a failure.
- **Gate 2 (Hard Fail)**: Any primary on-time success-rate drop, tail regression (candidate P95 $> 1.05 \times$ baseline P95), or valid 95% BCa lower bound $> 1$. A CI of $[1.01, 1.03]$ is `FAIL` even when rate and tail do not regress.
- **Gate 3 (Pass)**: Gate 1 and Gate 2 hold, $N_{\text{both}} \ge 5$, and the 95% BCa interval is non-degenerate with upper bound strictly $< 0.95$. An upper bound of exactly $0.95$ is not `PASS`.
- **Gate 4 (Inconclusive)**: Every other outcome, including a CI that spans 1, too few both-success pairs, and a zero-variance or undefined-acceleration interval. A constant apparent speedup is not reported as a point interval.
Cross-case adoption requires nonempty candidate-relevant physically certified precise primary cases and all applicable correctness/non-regression gates. Qualified secondary cases protect Fast, provisional-MOA and MOA-floor workflows without becoming primary speedup proof. Inconclusive or failed optional work keeps the validated baseline.

### Case-Specific Success Rates
The primary rate metric evaluated over all planned attempts $N_{\text{planned}}$:
- Feasible optimization cases: `physical_optimum_rate` (on-time `certified_optimal`).
- Infeasible cases: `proved_infeasible_rate` (on-time `certified_infeasible` under #36 equivalence).
- Explore sweep cases: on-time `curve_status === 'complete'`, or `infeasible` for a declared all-infeasible sweep, with full schedule coverage. Typed as `null` with reason for non-Explore cases. Rates use all planned attempts as the denominator.

### Qualified Secondary Benchmark Goal
A predeclared model-relative success goal for Fast, provisional-MOA or MOA-floor cases. Qualified model optima require a valid witness and applicable proof. Minimum-quality floor goals require a proved model bracket; separate interruption/availability goals protect retained witnesses without claiming a minimum or comparing arbitrary cheapest-build ties. Secondary checks cannot establish primary physical speedup. A witnessed-only result never counts as model proof, and missing evaluable evidence is not a non-regression pass.

### Supported External Build Export
A faithful projection of the instance tree into a verified external format. An ambiguous or unrepresentable instance/multi-copy build remains available in the in-app manifest but has external export clearly disabled; no occurrence is silently dropped and no external format version is invented.

### Disjoint Timing Trace Invariant
The accounting invariant partitioning total caller wall-clock time into non-overlapping spans with a signed discrepancy:
$\Delta_{\text{trace}} = T_{\text{client\_elapsed}} - \sum_{k} t_{\text{phase\_}k}$.
If $\Delta_{\text{trace}} < -1.0\text{ ms}$, the trace is flagged `overlapping_spans` and rejected. Otherwise, positive $\Delta_{\text{trace}} is recorded as `unclassified_residual_ms`.

### Versioned Request Identity
A deterministic canonical JSON SHA-256 hash uniquely identifying every parameter of an optimization or explore request across core problem definition, physical limits, objective weights and reference points, inventory multisets, and algorithm configuration, bound to explicit contract versions (ADR-0002, ADR-0003, ADR-0004, ADR-0005) and the full 64-character SHA-256 digest of `snapshot.json` (`219443b449f732f3702cd9a706e82646dfe0c2d0741900700d0d10cbd33b235c`).

### 5-Element Cache State Vector
A structured vector explicitly declaring the caching state of benchmark runs:
`[worker: fresh | reused, data: cold | warm, wasm: cold | warm, prep: cold | warm, endpoint_pre_state: cold | seeded | n/a]`
Replaces ambiguous boolean "warm" flags with reproducible manifest recipes and arm-isolated watchdog recovery.

### Alternating Paired Protocol
A comparative benchmarking protocol where paired arms alternate execution sequence per case ($A \to B, B \to A, A \to B$) with identical budgets, separate isolated worker threads per arm, and runner watchdogs terminating failing workers immediately upon timeout to prevent background execution leakage.

### Emission-Time Model Counters
Direct measurement of model dimensions (`matrix_rows`, `matrix_cols`, `model_total_variables`, `matrix_nonzeros`, `discrete_variables`) incremented at statement emission time within `lpBuilder.ts` (excluding bounds and objective rows), eliminating reparsing overhead on the solve path.

### Emitted vs. Native Metric Provenance
The distinction between emission-derived model quantities and actual native solver fields. The existing pretty-output wrapper and rounded logs do not provide trusted full-precision primals or dual proof. A pinned native/glue build, structured extraction before handle destruction and verified parsed-model representation are prerequisites; planned integration is not measured evidence.

### Time-to-Trusted-Certificate
The total elapsed wall-clock latency from public request creation until an independent physical build check validates with zero errors (`validateBuild` errors = 0) and physical optimality is certified (`physical_certificate === 'certified_optimal'`). Distinct from raw solver exit time; evaluates to `null` if uncertified.

### Containing Preset
A pre-assembled receiver and component supply whose integer quantities are preserved from source counts. The chosen base is paid once, supplied components have zero marginal purchase cost, and unused quantities can be stripped without resale credit. Availability of a containing preset never forces its purchase when a component has another legal source.

### Preset Stripping
The removal of unused pre-installed components from a purchased preset base at zero liquidation value (₽0 spend, ₽0 resale credit) without penalty.

### Owned Item (Stash Inventory)
A component already in the player's personal inventory (`owned_items?: string[]`), represented as element multiplicity in a multiset array ($N_{\text{owned}}(i)$). Validated before canonical hashing, cache lookup, or model generation, including direct solver entry. Omitted and empty both mean zero stock; otherwise the value is an array of at most 10,000 nonempty strings. Invalid input does not run a solve or invent infeasibility. The full validated multiset array is preserved in the canonical request telemetry hash. Reachable mods define an internal weapon-scoped acquisition projection. The authoritative decoded deficit is $d_i = \max(0, \text{installed}_i - N_{\text{owned}}(i) - \sum_b q_{b,i} base_b)$. The LP emits that quantity as an integer epigraph with linear lower inequalities and nonnegativity. It does not emit a nonlinear max row, and surplus surrogate value is not a purchase. The current `buy_i = x_i` alias is not revived. Issue #33 states when a proved single-capacity substitution is legal. Owned-supplied copies consume ₽0 of `max_price` and add ₽0 to the price objective. The decoded deficit for those copies is zero; that is not the obsolete `buy_i = x_i` row. In the output build manifest, instances are deterministically assigned by code-unit order of `instanceId` (preset first, owned second, purchased remainder). For items that cannot be acquired standalone under active market settings, stash quantity strictly caps the maximum number of copies that can be installed on the weapon: $\sum_s p_{i,s} \le \sum_b q_{b,i} base_b + N_{\text{owned}}(i)$.

### Owned Receiver
The naked receiver treated as the player's own when nothing can be bought as a base: the receiver has no legal offer and no preset of it has one under the request's market settings. It is then the only base, costs ₽0 and is never a purchase line; presets are never assumed owned, and the stash (`owned_items`) plays no part. When any base can be bought there is no owned receiver. Owner decision 2026-10-14 (`docs/adr/amendments/2026-10-14-owned-base-fallback.md`).

### Standalone Market Accessibility
Whether an item can be acquired standalone under the request's specific market configuration (`flea_available`, `barter_available`, `player_level`, `trader_levels`). An enabled barter at an accessible trader level constitutes an accessible standalone acquisition path.

### Out-of-Pocket Expenditure
Actual rubles spent to acquire the base and unowned components, counting direct currency spend (trader cash and flea market) plus the established RUB-equivalent valuation of required barter items when barters are enabled. Evaluates exact deficit purchases ($d_i$), strictly excluding owned and preset-supplied parts from budget consumption. The hard budget constraint `max_price` applies strictly to out-of-pocket expenditure.

### Required Slot
A slot marked as mandatory (`required: true`).
- **Root Required Slot**: Mandatory for the weapon itself (occupancy = 1). If a root required slot has zero accessible candidates, the problem is proved physically infeasible.
- **Mod-Owned Required Slot**: Mandatory **conditional on its parent instance being selected** (occupancy = $x_{\text{owner\_instance}}$). If empty, that parent instance is forced off ($x_{\text{owner\_instance}} = 0$); alternative parent/attachment paths remain valid.

### Proved Infeasibility
A precise, MOA-independent determination that the physical feasible set is empty, under the Issue #36 domain gates. Fast-model infeasibility and provisional-MOA infeasibility do not receive `certified_infeasible`. Distinct from malformed input, unproved source data, and incomplete runs halted by time or node limits.
