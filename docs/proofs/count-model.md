# The certified count model of Precise: domain-wide lifting and projection proof

Status: **Revision 1 (2026-10-12)**, after the adversarial review (`docs/proofs/count-model.review.md`) and the owner decisions of
2026-10-12 (F1, G1, G2, GAP 8a; section 12 maps every review finding to its change). Stage 3, workstream 3.2; ADR 0013 section 7; refs #40.
**Amendment 2026-10-13** (owner, F1 extended to first opinions with a verified build): Proposition F1' in section 4.2, section 13.
**Amendment 2026-10-18** (owner, G1 amended: the a-priori cap bound): Proposition A, section 16.
**Amendment 2026-12-27** (grouped slots before the relaxed edges): Lemma G and Theorem G, section 17.
**Amendment 2026-12-27** (weight nodes without weight rows): Lemma W, section 19. It replaces the node rows, the TED row, Lemma T's knee case and the root split at 3 kg.
**Amendment 2026-12-27** (small matrix entries kept, one more qualification check): section 20. It narrows A3 as observed.
**Amendment 2026-12-27** (payoff endpoints with tie-break weights and grouped slots): section 21.
**Amendment 2026-12-28** (a tight form of the grouped text, solved before the plain one): Lemma X, Lemma G' and Theorem X, section 22.
**Amendment 2026-12-28** (a floor on TED, the weight ladder, transfers between floors): Lemma D, Lemma K, Proposition T, section 23.
**Amendment 2026-10-18.** The shared Fast and Precise clamp emitter now specializes on the original enclosed bounds.
Section 3.2 proves the leaf-only formulations, finite auxiliary domains, and tiny-endpoint protection. Its symbol references supersede the historical clamp line citations below. Historical run counts in section 11 are unchanged and are not evidence for this amendment.
Written against branch `impl/stage2-correctness-cutover` at commit `a19041c`; Revision 1 re-cites every `file:line` at the working tree of
the Revision 1 change (base `dae163a` plus the code changes of section 12; no file under `reference/oracle/` changed, so oracle citations
are unchanged). On 2026-10-13 the citations were re-cited at `a5ab8e4` (branch `perf/ted-seed-incumbent`), except those marked as
Revision 1 lines. Paths are relative to `frontend/` unless they start with `docs/`.

ADR 0013 section 7 asks for "the mathematical domain-wide lifting/projection proof for repaired precise placement/acquisition and
conservative bounds, including all conflict/required/rootedness/quantity assumptions". This document is that proof for the model
production Precise actually solves since Phase 2.10: the template **count model** built through the proof layer (`specializeCount`),
solved by `solvePrecise`. Finite-fixture gates and real-gun runs are cited in section 11 as corroboration only; no proof step rests on
them.

Places where the code does not support a step as written are marked **GAP** with a severity (affects certificates / affects published
non-certificate bounds / affects completeness only / documentation) and what would close them. Section 10 collects them.

---

## 0. Reading guide and the two claims

The proof separates two claims that are easy to conflate.

1. **Exactness of the target model (Theorem E, section 3.4).** Let `M*` be the count model with every constructed coefficient at its
   exact rational value and no outward padding. For a request that reads no TED, the integer feasible set of `M*` projects (base,
   installed multiset) onto exactly the projections of the physical domain the Stage 1 oracle defines, and on each projection the best
   objective of `M*` equals the oracle's exact score. This is Gates A/B/C stated for the whole declared domain instead of one fixture.
2. **Soundness of production's certificates (Theorem S, section 8).** Production does not solve `M*`; it solves the *emitted* model
   `M^E` (padded right-hand sides, double coefficients, a secant for TED, cuts) with a floating-point MIP solver. What transfers is:
   every physical build lifts into `M^E` (an outer relaxation), every published witness is a physical build, every published bound is
   an upper bound of the physical optimum *under the stated native assumptions*, and a certified infeasibility implies the physical domain
   is empty under the same assumptions. Exactness (claim 1) is what makes the optimum *reachable* by a validated witness; soundness
   (claim 2) only needs lifting.

What is **not** proved, ever, is that HiGHS is correct. Its correctness enters as named assumptions (section 9.2), exactly as
owner decisions 4, 5, 5a and 5b state them.

### Notation

- `w` the weapon, `r` the request (`SolveParams` after normalization), `tau = resolvePreciseTolerance(r)`
  (`src/solver/physical/solvePrecise.ts`): the requested `objectiveTolerance`, by default `1e-5` or more (section 18).
- `Q` the rationals. Every binary64 value `x` of the data or request denotes the exact rational `[x]` it encodes (oracle `fromBinary64`,
  production `ratFromDouble`, `src/solver/physical/exact.ts:61`); INTERPRETATIONS.md choice 3.
- For a build `B`: `n_t(B)` the number of installed copies of template `t`; `e_{rho,c}(B)` the number of copies of `c` installed in a
  physical slot whose raw (template) slot id is `rho`; `o_rho(B) = sum_c e_{rho,c}(B)` the occupancy of raw id `rho`; `b(B)` the base.
  `pi(B) = (b(B), n(B))` is the projection of ADR 0010 section 3; `sigma(B) = (b(B), e(B))` the *signature* (it determines `pi(B)` and
  every `o_rho(B)`).

---

## 1. Definitions

### 1.1 The declared domain

A weapon is in the **declared domain** when `preparePhysicalWeapon(lookup, w)` (`src/solver/physical/blueprint.ts:305-732`) returns
without throwing. In particular:

- **(P1) no slot-id collision**: a raw slot id belongs to exactly one template, and one template does not declare an id twice
  (`blueprint.ts:381-397`, `SLOT_ID_COLLISION`). So `owner(rho)` is a function of the raw id.
- **(P2) acyclic reachable part graph**: let `H` be the directed graph on templates with an edge `t -> c` whenever `c` is a *retained*
  allowed id of some slot of `t` (retained = a `mod` entry of the lookup, or the receiver id; `blueprint.ts:355-368`), restricted to the
  templates reachable from the receiver. The breadth-first unrolling (`blueprint.ts:416-456`) expands every retained candidate of every
  occurrence, never prunes, and throws `CYCLIC_PART_GRAPH` as soon as a candidate equals a template on its own root path
  (`blueprint.ts:439-442`). Hence: the blueprint prepares (with `OCCURRENCE_LIMIT` not hit) **iff** `H` is acyclic. Proof: if `H` has a
  cycle `t -> ... -> t` reachable from the receiver, the unrolling creates an occurrence of `t` (reachable), then the chain of occurrences
  along the cycle (each is expanded because nothing prunes), and the ancestor test fires at the repeat; conversely, if `H` is acyclic, no
  template is its own ancestor on any root path, so the test never fires. An allowlist that names the receiver is a cycle (the receiver is
  an ancestor of everything), as the amendment states.
- **(P3)** no slot mixes ammunition and parts (`MIXED_AMMO_SLOT`, `blueprint.ts:369-379`); ammunition-only slots are removed
  (INTERPRETATIONS.md choice 15); presets are on their own receiver with nonnegative integer counts (`BAD_PRESET`, `blueprint.ts:287-303`).
- **(P4)** at most `DEFAULT_MAX_OCCURRENCES = 4,000,000` item occurrences (`blueprint.ts:54`, `:447-453`). Production never passes another
  limit (`solvePrecise.ts:187`).

A request is **accepted** when `prepareSubproblemDomain` and `specializeCount` accept it (finite caps, levels and weights, a valid
`owned_items` multiset, an ideal point when Tchebycheff is on: `src/solver/physical/specializeFast.ts:346-384`,
`src/solver/physical/ownedItems.ts`, `src/solver/physical/acquisition.ts:49-69`). Malformed input is a typed error, never a verdict, and is
out of scope.

Cyclic data (P2 false) is out of scope: it is an internal error (amendment `docs/adr/amendments/2026-10-12-acyclic-precondition.md`).

### 1.2 The physical domain (the Stage 1 oracle)

The truth is the oracle (`reference/oracle/`). `runOracle` (`reference/oracle/oracle.ts:60-97`) enumerates every accessible base times every
rooted tree of non-excluded items (`reference/oracle/enumerate.ts:59-151`) and keeps exactly the builds `inspectBuild` accepts
(`reference/oracle/validate.ts:71-274`). Since the enumerator generates every structurally legal tree, the physical feasible set is

    F_phys(w, r) = { B = (base, placements) : inspectBuild(B) reports no violation },

with path-derived instance ids `parent/slot:item` (`reference/oracle/build.ts`, `childInstanceId`). A build is accepted iff all of the
following hold (oracle code in brackets; all arithmetic exact in `Q`):

| Rule | Statement | Oracle |
| --- | --- | --- |
| R-base | the base is the naked receiver or a preset of `w`, and has a legal offer; or, when no base of `w` has a legal offer, it is the naked receiver, owned, at price 0 (section 15) | `validate.ts:78-86`, `acquisition.ts:158-180` |
| R-id | child instance ids are unique and are not the root id | `validate.ts:88-105` |
| R-root | every placement's parent is the root or a placed instance, and every placement is reachable from the root | `validate.ts:107-128` |
| R-slot | the parent declares the slot id; the item is in that slot's allowlist | `validate.ts:139-149` |
| R-cap | each physical slot `(parentInstance, slotId)` holds at most one child | `validate.ts:134-138` |
| R-anc | no template repeats an ancestor template (the receiver included) | `validate.ts:150-162` |
| R-req | every required slot of the receiver and of every placed rooted instance is occupied | `validate.ts:165-177` |
| R-tconf | no two present templates conflict (either side listing; the receiver is present) | `validate.ts:179-201` |
| R-self | a self-listing template has at most one copy | `validate.ts:186-188` |
| R-sconf | if `p` is placed and `rho` is in `p`'s conflicting slot ids, no placement (any, `p` itself included) sits in a slot with id `rho` | `validate.ts:202-212` |
| R-excl | no placed item is excluded by id or by a category of its chain | `validate.ts:214-224` |
| R-incl | every included id is placed at least once; every include group has a placed item whose chain meets it | `validate.ts:225-232` |
| R-qcap | per item, units beyond (selected preset supply + owned) need a legal standalone offer | `validate.ts:233-237`, `acquisition.ts:241-315` |
| R-price | `spend <= max_price`, `spend` = cheapest legal base lot + sum over items of the exact minimum whole-lot cover of the deficit `d_i = max(0, n_i - q_{b,i} - own_i)` | `validate.ts:242-244`, `acquisition.ts:128-156` |
| R-ergo | `clamp(raw ergonomics, 0, 100) >= min_ergonomics` | `validate.ts:246-248` |
| R-rec | `nakedV (1 + R) <= max_recoil_v`; `(nakedV + nakedH)(1 + R) <= max_recoil_sum`, `R` the summed recoil modifier | `validate.ts:249-255` |
| R-mag, R-sight | `max(receiver value, installed values) >= limit` | `validate.ts:256-261` |
| R-weight | receiver weight + installed weights `<= max_weight` | `validate.ts:262-264` |
| R-moa | `MOA = COI_eff (1 - A/100) K <= max_moa`, `A` the installed accuracy sum, `COI_eff` the largest positive installed COI or the intrinsic one, `K = 1000000/29089` | `validate.ts:265-267`, `stats.ts:53-64` |
| R-ovs | under Prevent Overswing, `TED = clamp(clamp(raw) f, 0, 100) - q(W) >= 0`, `f = max(0, 1 + equip_ergo_modifier)`, `q(W) = max(0, 100 - 300/W)` | `validate.ts:268-270`, `stats.ts:17-36` |

The **score** (`reference/oracle/score.ts:26-85`): `fE = 10 x (TED if use_true_ergo else clamp(raw, 0, 100))`, `fR = 1000 R`, `fP = spend`;
weighted `score = (e/10) fE - r fR - (p/1000) fP`; augmented Tchebycheff with `c_a = w_a / (sum max(range_a, 1))`,
`score = 0.01 (c_e fE - c_r fR - c_p fP) - max over active axes of the signed deviations`, the payoff table being an input
(INTERPRETATIONS.md choices 9, 16, 17). Weights resolve as `max(0, w)` with defaults `1, 1, 0` (`resolve.ts:227-240`). The MOA model is
the provisional ADR 0006 model in both the oracle and production; a MOA-dependent result is fenced to model-relative statuses
(`src/solver/physical/outcome.ts`), which does not change what is proved here.

`OPT(w, r) = max { score(B) : B in F_phys }` (finite set; `-infinity` when empty).

**Data correspondence.** The oracle reads the reference fixture schema; production reads the production `ItemLookup`. The proof is stated
over the production data with the oracle's rules transported through the bridge (`reference/bridge/`, INTERPRETATIONS.md choices 10 and
15): trader keys canonicalized (`acquisition.ts:47`), the flea gate per item (`domain.ts:147-150`), barter lot prices computed exactly by the
data layer (`src/solver/physical/barterPrice.ts:17-24`), naked receivers trader-only, allowlist entries that are not mods dropped, receiver
magazine capacity 0, category chains. That this transport is faithful is **assumption A-DATA** (section 9.1), corroborated by the bridge
tests, not proved.

### 1.3 The request masks (`src/solver/physical/domain.ts:152-310`)

Per template `t >= 1` (`domain.ts:198-231`):

- `excluded(t)`: id excluded or a category of `t`'s chain excluded;
- `receiverBanned(t)`: the receiver lists `t` or `t` lists the receiver (`blueprint.ts:527-538`);
- legal standalone lots `Lots_t` (offer index, lot size `>= 1` integer, price `>= 0`; `acquisition.ts:83-136`), the supply `q_{b,t}` of every
  accessible preset base `b`, the owned count `own_t`;
- `supply(t)` = `standalone` if `Lots_t` is nonempty, else `capped` if some accessible preset supplies `t` or `own_t > 0`, else `none`.

Template-level reason: active iff not excluded, not receiver-banned and `supply != none` (`domain.ts:224-230`).

Accessible bases `Bases`: the naked receiver if it has a legal offer, then each preset with a legal offer (`domain.ts:171-189`), each with
`price_b` = its cheapest legal stored price. When that list is empty, `Bases` is the owned naked receiver alone, with `price_b = 0` and no
preset supply (section 15).

Occurrence masks (`domain.ts:238-289`): **viable** bottom-up (template-level active, and every required slot it owns has a viable candidate),
**contradictions** (a root required slot with no viable candidate; "no base" cannot happen since section 15), **active** top-down (viable,
owner active, domain not empty).

### 1.4 The count model as emitted

`specializeCount(blueprint, domain, r, node?)` (`src/solver/physical/specializeCount.ts:129-138`) asserts Lemma 1 on the domain
(`specializeCount.ts:66-81`) and calls `specializeFast(..., { certified: true })` (`specializeFast.ts:1290-1360`). For an empty domain it
returns a one-row contradiction (`specializeFast.ts:1214-1257`) and production never solves it (`solvePrecise.ts:614-619`).

**Template graph** (`src/solver/physical/templateGraph.ts:61-140`). `T_act` = receiver + templates with an active occurrence (`:66-68`).
For each raw id `rho` owned by an active template: `C(rho)` = the union over active occurrences of the owner of the templates of their active
candidates in their slot of id `rho` (`:74-88`); `rho` is a *graph slot* when `C(rho)` is nonempty (`:93-115`); `req(rho)` its required flag.
`topological` is Kahn's order of `T_act` (`:117-128`); `U_t = maxCopies[t]` (`:147-179`): `U_0 = 1`, and for `c >= 1`
`U_c = max(1, min(activeCount(c), [selfconflict ? 1 : inf], K_c(receiver)))` with `K_c(t) = [t = c] + sum over graph slots rho of t of
max over d in C(rho) of K_c(d)`.

**Columns** (all with finite declared bounds; `src/solver/physical/lpText.ts:98-112` refuses anything else):

| Column | Domain | Kind | Code |
| --- | --- | --- | --- |
| `base_b`, `b in Bases` | [0,1] | binary | `specializeFast.ts:597-600` |
| `n_t`, `t in T_act \ {0}` | [0, U_t] | integer (binary if `U_t = 1`) | `:601-604` |
| `e_rho_c`, graph slot `rho`, `c in C(rho)` | [0, min(U_owner(rho), U_c)] | integer | `:605-616` |
| `z_t` (only for `U_t > 1` and `t` in a conflict clique, a slot-conflict row or the MOA rows) | [0,1] | binary | `:620-632` |
| `lot_t_k` (`lots` mode) | [0, ceil(surrogateMax_t / size_k)] | integer | `:676-682` |
| `raw_ergo, capped_ergo, rec_mod, rec_axis, price_axis, weight, acc_total` | active-range enclosures | continuous | `:808-834` |
| clamp selectors `c1_*`, `c2_*` | [0,1], none in a single regime, one in a hinge, three across both thresholds | binary | `specializeFast.ts`, `emitClamp` |
| upper-hinge complement; full-hull segment sources | [0,1]; [A,0], [0,100], [0,U], respectively | continuous | `specializeFast.ts`, `emitClamp`; section 3.2 |
| `gear_ergo, eff_ergo, ted` (TED requests) | exact enclosures | continuous | `:850-891` |
| `ergo_axis`, `*_n` (power-of-two read-throughs), `tch_t`, `total_obj` | exact or outward enclosures | continuous | `:893-895`, `:1040-1049`, `:1096-1104` |

Here `surrogateMax_t = max(0, U_t - own_t)`.

**Row families** (row names are matched to families by `familyOfRow`, `specializeFast.ts:289-314`, `:464-467`; a row with no variable
left after merging is dropped when true and becomes a `contra_k` row `zero_col >= 1` when false, `:531-562`):

| Family | Rows | Code |
| --- | --- | --- |
| base choice | `sum_b base_b = 1` | `:694-696` |
| parentage | `in_t: n_t - sum_{rho : t in C(rho)} e_rho_t = 0` | `:701-706` |
| slot capacity / required | root `rho`: `sum_c e = 1` if required, `<= 1` if optional and `|C(rho)| > 1` (else the column bound `<= 1`); mod `rho`: `sum_c e - n_owner(rho) = 0` if required, `<= 0` otherwise | `:708-716` |
| presence link | `n_t - U_t z_t <= 0`, `z_t - n_t <= 0` | `:627-629` |
| template conflict | for each clique `K` of `cliqueCover(conflict pairs, T_act)`: `sum_{t in K} pres_t <= 1`, `pres_t = n_t` if `U_t = 1`, else `z_t` | `:730-732`, `:417-461` |
| slot conflict | for each active blocker `t` and blocked raw id `rho` that is a graph slot: `sum_c e_rho_c + V_rho pres_t <= V_rho`, `V_rho = min(U_owner(rho), sum_c max(e_rho_c))` | `:733-745`, `:720-724` |
| includes | `incl_t: n_t >= 1` (an unknown or inactive id: constant false row); `catreq_g: sum_{t active, chain(t) meets g} n_t >= 1` | `:748-762` |
| supply cap | `capped` `t`: `n_t - sum_b q_{b,t} base_b <= own_t` | `:653-657` |
| lot cover | `lots` `t`: `sum_k size_k lot_t_k - n_t + sum_b q_{b,t} base_b >= -own_t` | `:676-687` |
| wallet | `price_axis - sum_b price_b base_b - sum_{linear t} unit_t n_t - sum lot prices x lot = 0` | `:898-902` |
| statistics | `raw_ergo = erg_0 + sum n_t erg_t`; `rec_mod = sum n_t rec_t`; `rec_axis = 1000 rec_mod`; `weight = w_0 + sum n_t w_t` (TED or a weight cap); `acc_total = sum n_t acc_t` (MOA cap) | `:836-842` |
| first clamp | bound-specialized `capped_ergo = clamp(raw_ergo, 0, 100)`; 1, 3, 4, or 7 rows as in section 3.2 | `specializeFast.ts`, `emitClamp`, `emitStatistics` |
| gear and second clamp | `gear_ergo = f capped_ergo` (one row if `f` is a double, else `f_lo capped <= gear <= f_hi capped`); the same specialized clamp gives `eff_ergo = clamp(gear_ergo, 0, 100)` | `specializeFast.ts`, `emitStatistics` |
| TED | on an exact line: node rows on `weight`, `ted - eff_ergo + slope weight = -intercept`; on a chord (section 19): no node rows, the same row with `<=`, `ted - eff_ergo <= 0`; `ted >= 0` under Prevent Overswing | `:813-833`, `:865-891` |
| caps | `price_axis <= max_price`; `capped_ergo >= min_ergonomics`; recoil caps padded (below); magazine/sighting `sum_{t: value_t >= L} n_t >= 1` unless the receiver reaches `L`; `weight <= max_weight` | `:906-940` |
| MOA | per active positive-COI template `t`: `(c_t/100) acc - M_t pres_t [+ M_t sum_{coi_b > coi_t} pres_b] >= c_t - L - M_t` padded; fallback `(c_0/100) acc + M_fb sum_b pres_b >= c_0 - L` padded | `:960-983`, `proof.ts:129-176` |
| objective | `total_obj = sum_j c'_j axis_j - tch_t`; Tchebycheff `tch_t + c'_e ergo_axis >= rhs`, `tch_t - c'_a axis_a >= rhs` padded | `:1001-1109`, `proof.ts:297-359` |

Here `c_t = [coi_t] K` (exact), the emitted coefficient of `acc` is the nearest double of `[coi_t] x 10000/29089` (`proof.ts:151-161`),
`M_t` is the smallest double at least the exact need `max(0, max over A in [a_lo, a_hi] of c_t (1 - A/100) - L)`, raised to `1e-6` when
positive (`proof.ts:129-140`). The dominance terms are written iff barrels of different COI are active and (`moaDominance = 'always'` or
`L < 0` and `a_hi > 100`) (`specializeFast.ts:968-970`).

**Padding (the proof layer).** A *constructed* row (a coefficient that is not a binary64 leaf: the recoil-sum coefficient, the MOA
`c/100` coefficients, the Tchebycheff `c_a`) is emitted with right-hand side `paddedRhs` (`proof.ts:92-103`): for target row
`sum a_i y_i (>= | <=) r` with emitted coefficients `a'_i` and column magnitude bounds `B_i`, the need is `r -/+ sum |a'_i - a_i| B_i`
(exact) and the emitted value is the largest double `<=` the need (`>=`) or the smallest `>=` it (`<=`). Every other coefficient is a
binary64 leaf of the data, a small integer, a power of two, or an exactly checked power-of-two row scaling of those values
(Lemma H), so the text *is* the model there. One constructed right-hand side is padded the
same way: the vertical recoil cap `cap - nakedV` (`specializeFast.ts:915-918`, `paddedRhs` with a zero deficit), which Theorem L treats as a
padded row.

**Target model `M*`.** The same columns and rows with every constructed coefficient at its exact rational value and no padding.

**Texts.** `lp(cuts)` is `M^E` with integer no-good cuts spliced in (`specializeFast.ts:1321`, `src/solver/physical/fastCut.ts:44-102`);
`lpRelaxedEdges()` is the same text with every `e_rho_c` continuous over its declared domain (`specializeFast.ts:1322`, `lpText.ts:150-153`).

**Node.** For a TED request (TrueErgo or Prevent Overswing) the model is specialized on a weight node `[lo, hi]`: rows on `weight` when the line is exact (section 19), and the
penalty line of `secantOfPenalty` on the node clipped to the active weight range (`specializeFast.ts:818-833`, `:865-878`,
`src/solver/physical/spatial.ts:81-107`).

---

## 2. Lemma 1 and the structural corollaries

### Lemma 1 (template determinism)

*On the declared domain, for every raw id `rho` and every active occurrence `v` of `owner(rho)`, the set of templates of the active
candidates of `v`'s slot of id `rho` equals `C(rho)`.*

*Proof.* (i) **Unrolled subtrees are template-determined.** For a template `t` let `Tree(t)` be the labelled tree whose root is `t` and
whose root has, for each slot definition of `t` in order, the retained candidates in allowlist order, each with subtree `Tree(c)`. It is
finite because `H` is acyclic (P2). The unrolling appends, for occurrence `v`, the slots `resolveSlotDefs(template(v))` (memoized per
template, `blueprint.ts:344-404`) and, per slot, one candidate occurrence per retained candidate in definition order (`:430-446`); the
ancestor test only throws, it never skips. By induction on the height of `Tree(template(v))`, the subtree at `v` is label-isomorphic to
`Tree(template(v))` (labels: templates, raw slot ids, required flags).

(ii) **Viability is template-determined.** The template-level reason depends on the template only (`domain.ts:198-231`). Viability of `v`
is computed from its template-level reason and the viability of the candidate occurrences of its required slots (`domain.ts:238-255`). By
induction on height and (i), `viable(v) = V(template(v))` for a function `V` of templates.

(iii) **Active candidates.** For `v > 0`, `active(v)` iff the domain is not empty, `viable(v)` and `active(owner(v))` (`domain.ts:275-288`;
`reachable[v]` requires `reason[v] = ACTIVE`, i.e. viable). So for an active `v` and its slot `s` of raw id `rho`, a candidate occurrence `c`
is active iff `V(template(c))`, and the set of active candidate templates is `{ d in Allow_ret(rho) : V(d) }`, which does not depend on `v`.
The union over active occurrences of the owner (nonempty because the owner is active) is that same set: `C(rho)`. QED

The proof is simpler than the research version (`docs/research/acyclic-fast-exactness.md` section 4), which assumed only the *active*
graph acyclic and had to reason about pruned edges; production guarantees the stronger condition (P2), under which the ancestor rule prunes
nothing.

**Code assertion.** `assertCountModelApplies` (`specializeCount.ts:66-81`) checks the conclusion on the very domain: for every active
occurrence and every slot it owns, the distinct active candidate templates equal `C(rho)` (or the empty set when `rho` is no graph slot)
(`specializeCount.ts:87-120`). A failure throws `DOMAIN_INCONSISTENT`, which `solvePrecise` reports as a `SolverError`, never as a fallback
(`solvePrecise.ts:621-626`). The assertion is redundant on the declared domain (Lemma 1), so a failure would mean a defect of the blueprint
or the masks.

### Lemma 2 (the masks lose no physical build)

*If `B in F_phys`, then the domain is not empty and every placement of `B` is at an active occurrence of the blueprint (identifying a
placement with the occurrence of the same path-derived id).*

*Proof.* Each placement's path is a sequence of (raw slot id, allowed item) pairs (R-root, R-slot); every such item is retained (A-DATA),
so the path names an occurrence of the unrolling. Template level: not excluded (R-excl), not receiver-banned (R-tconf: the receiver is
present), and `supply != none` (otherwise any installed copy is a unit beyond preset plus owned supply with no legal offer, violating
R-qcap; preset supply counts only the selected base, which is accessible by R-base, and `domain.ts:207-211` counts every accessible preset).
Viable: by induction on height, every required slot of the occurrence is occupied in `B` (R-req) by a placement whose occurrence is viable.
Active: by induction on depth (R-root). The domain is not empty: `B`'s base is accessible (R-base) and each root required slot holds a
viable placement. QED

### Corollary 1 (trees are template trees)

Let `TT` be the set of finite rooted trees whose root is the receiver and in which a node of template `t` has, for each graph slot `rho` of
`t`, at most one child, of a template in `C(rho)`, and exactly one child when `req(rho)`; children are attached only through graph slots.
Then the map "placements to template tree" is a bijection between the structurally legal trees (R-id to R-req) built of active occurrences
and `TT` (ids are path-derived and determined by the tree).

*Proof.* A structurally legal tree of active occurrences is in `TT` by Lemma 1 (each child's template is an active candidate, hence in
`C(rho)`; a required slot of an active node is a graph slot because the node is viable, so the slot has a viable, hence active, candidate).
Conversely, build the occurrences of a tree of `TT` top-down: the root is active; under an active occurrence of `t`, the candidate occurrence
of a child template `c in C(rho)` exists and is active by Lemma 1. R-anc holds because `H` is acyclic (a repeat on a root path is a cycle of
`H`). QED

### Lemma 3 (copy bounds)

*For every `B in F_phys` and template `t`: `n_t(B) <= U_t`, and `e_{rho,c}(B) <= min(U_owner(rho), U_c)`.*

*Proof.* Distinct copies are distinct active occurrences (Lemma 2), so `n_t <= activeCount(t)`. A self-listing template has `n_t <= 1`
(R-self). By Corollary 1 the tree is in `TT`; by induction in reverse topological order, the number of copies of `c` in the subtree of a node
of template `t` is at most `K_c(t)` (a node holds at most one child per slot). `topological` covers every active template because the
graph is acyclic (every active template other than the receiver has an in-edge, so Kahn's algorithm reaches it), so every `K_c(t)` is
computed (`templateGraph.ts:158-176`). An edge count is bounded by the copies of the owner (one child per slot per copy) and of the child.
QED

**GAP G7 (documentation).** `copyBounds` does not assert that `topological` contains every active template; a template Kahn's algorithm
missed would get `K = 0` and an unsound bound. On the declared domain this cannot happen (Lemma 3), so no certificate is affected; an
assertion `topological.length === |T_act|` would make the dependency explicit.

---

## 3. Lifting and projection

### 3.1 The lifting map

For a node `N = [lo, hi]` (or no node) and `B in F_phys` with `W(B) in N`, define `Lambda(B)`:

- `base_b = 1` for `b = b(B)`; `n_t = n_t(B)`; `e_rho_c = e_{rho,c}(B)`; `z_t = [n_t >= 1]`;
- statistics columns at their exact values (`raw_ergo`, `rec_mod`, `rec_axis`, `weight`, `acc_total`); clamp selectors and auxiliaries
  at the lift of Lemma H below, with either adjoining segment permitted at 0 or 100; `capped_ergo`, `gear_ergo = f capped_ergo`
  (exact `f`), `eff_ergo`; `ted = eff_ergo - (slope W + intercept)`;
- lots: a minimum-cost whole-lot cover of `d_t(B)` over `L_t = nonDominatedLots(Lots_t)` with `lot_t_k <= ceil(surrogateMax_t / size_k)`
  (exists by Lemma A below); `price_axis` the wallet value;
- `ergo_axis = 10 x (ted or capped_ergo)`; read-through columns `axis / 2^k`; `tch_t` = the exact maximum signed deviation over active axes;
  `total_obj` the objective expression; for every cut binary, the value that satisfies its row (Lemma C).

### 3.2 Arithmetic and clamp lemmas

**Lemma N (active ranges are enclosures).** `computeActiveBounds` (`src/solver/physical/bounds.ts:33-83`) returns, for weight, raw
ergonomics, recoil sum and accuracy sum, intervals that contain the exact value of every `B in F_phys`.

*Proof.* The reverse sweep computes, per active occurrence, the floating minimum and maximum over trees of active occurrences of the
statistic of its subtree (required slots add the extreme child, optional slots add `min(0, .)` / `max(0, .)`). Every tree of `B` is such a
tree (Lemma 2). Binary64 addition is monotone in each argument, so the computed minimum is at most the computed value of `B`'s own tree under
the same evaluation order, which differs from the exact value by at most `gamma_m sum_{v in B} |x_v| <= gamma_m absSum` with `m` the number
of terms; `sumEnclosure` (`src/solver/physical/numeric.ts:60-64`) widens by `nextUp((m+1) u absSum)` with `m` the active occurrence count + 1,
and `(m+1) u >= gamma_m = m u / (1 - m u)` whenever `m^2 + m < 2^53`, which (P4) guarantees (`m <= 4,000,002`). Products do not occur;
subnormal sums are exact. The receiver contributes to weight and ergonomics only, as in the oracle (`bounds.ts:48`). QED

**Lemma A (acquisition is exact).** Fix a base `b` and counts `n`. For each `t` let `d_t = max(0, n_t - q_{b,t} - own_t)`.

1. *Dominance.* The minimum whole-lot cover cost of `d_t` over `Lots_t` equals that over `L_t = nonDominatedLots(Lots_t)`
   (`specializeFast.ts:399-410`). An offer is dropped only when an earlier offer in the order (price ascending, size descending) has price
   `<=` and size `>=` (the running `largest` is attained by a kept offer); replacing each dropped lot by its dominator keeps the cover and does
   not raise the cost. Repeated equal offers are dropped likewise.
2. *Lot bounds.* Some minimum cover has `lot_k <= ceil(d_t / size_k) <= ceil(surrogateMax_t / size_k)`: among minimum covers take one with
   the fewest lots; if `lot_k > ceil(d_t/size_k)`, dropping one lot of kind `k` leaves `size_k ceil(d_t/size_k) >= d_t` units and does not
   raise the cost (prices are `>= 0`: trader and flea prices are positive, `acquisition.ts:93-106`; a barter lot price is accepted when
   `>= 0`, `acquisition.ts:102`, and is the barter's positive exact total rounded half-up to an integer, so a total in `(0, 1/2)` is a **free
   lot** of price `0`, `barterPrice.ts:22-23`, oracle `acquisition.ts:79-81`, identically in both; a free lot is still a cost `>= 0`, which is all
   this step uses), contradicting minimality of the lot count. And `d_t <= surrogateMax_t` because `n_t <= U_t` (Lemma 3).
3. *Modes* (`specializeFast.ts:641-690`): `capped` (no legal offer): the oracle allows no paid unit, so the rule is `n_t <= q_{b,t} + own_t`,
   which is the `supcap` row. `covered` (`surrogateMax_t = 0`): `own_t >= U_t >= n_t`, so `d_t = 0`, cost 0, no row needed. `linear`
   (no preset supply, no stock, and either one non-dominated lot of size 1 or `U_t = 1`): `d_t = n_t`; with one non-dominated unit lot every
   legal lot has size 1 and the cheapest price is `lots[0].price`, so the cover costs `n_t x lots[0].price`; with `U_t = 1` a cover of at most
   one unit costs the cheapest lot price, `lots[0].price` (sorted by price). `lots`: the cover row says exactly "the lots deliver at least
   `n_t - q_{b,t} - own_t` units", equivalently at least `d_t` units (lots are nonnegative).
4. *Wallet.* With base binaries summing to one, `price_axis = price_b + sum_t cost_t(lots)`, and `price_b` is the oracle's base price
   (cheapest legal lot of the base). Hence for every model point with base `b` and counts `n`, `price_axis >= spend(b, n)`, with equality at a
   minimum cover, which `Lambda` chooses. The bound `price_axis <= priceUpper` holds at `Lambda(B)` because a minimum cover costs at most
   `sum_k price_k maxLots_k` (plus the base price), and `priceUpper` is the floating sum of these terms widened by `sumEnclosure`
   (`specializeFast.ts:643-689`). Unlike the sums of Lemma N, each term is a floating **product** (`unitPrice * maxCopies`, `:671`;
   `lot.price * lot.maxLots`, `:680`), which adds one rounding of relative size `u` per term. The widening still covers it: a sum of `N`
   rounded products in evaluation order differs from the exact sum by at most `gamma_N` times the sum of absolute values, and `priceTerms`
   (`:644`, `:672`, `:681`) starts at `bases.length >= 1` and counts every product term, so the `m` handed to `sumEnclosure` is at least
   `N` (the number of roundings on any term's path) and `(m+1) u >= gamma_m >= gamma_N` covers it, as in Lemma N (P4 bounds `m`).

There is no explicit deficit surrogate column `u_i`. ADR 0009 principle 1 describes an "unreduced Stage 3 baseline" with `u_i`; the count
model substitutes it into the cover row and applies the dominance, lot-bound and linear reductions, and the decoded deficit `d_i` is never read
from the solver: the validator recomputes it from the placements (`src/solver/physical/validate.ts`, `acquire`-equivalent). Lemma A is the
proof those reductions require. **GAP G6 (documentation):** ADR 0009's baseline text and the emitted form differ; the ADR (or this proof's
reference from it) should record that the count model's acquisition rows are the substituted form.

**Lemma H (bound-specialized clamp).** Let `x` retain its finite enclosed domain `[L,U]`, let `C = 100`,
and let `y` retain `[clip(L),clip(U)]`, where `clip(v) = min(C,max(0,v))`.
The rows of `emitClamp` have exactly the integer projection `y = clip(x)`. Every such graph point has a finite lift.
The conclusion is independent of objective weights and holds in both integer-edge and relaxed-edge texts.

Classification uses the original closed interval, in this order.

| Condition after preceding cases are excluded | Graph rows | Added binaries | Added continuous columns | Rows |
| --- | --- | --- | --- | --- |
| `U <= 0` | `y = 0` | 0 | 0 | 1 |
| `L >= C` | `y = C` | 0 | 0 | 1 |
| `L >= 0` and `U <= C` | `y - x = 0` | 0 | 0 | 1 |
| `U <= C` | lower hinge below | 1 | 2 | 4 |
| `L >= 0` | upper hinge below | 1 | 1 | 4 |
| otherwise | full hull below | 3 | 3 | 7 |

For endpoint safety let `tau = HIGHS_SMALL_MATRIX_VALUE = 1e-9` and `delta = MIN_BIG_M = 1e-6`.
Start with `A = L`, `B = U` in a lower hinge, and `D = L` in an upper hinge.
Before enlarging a tiny endpoint, attempt to multiply its entire row, including its RHS, by a positive power of two.
Accept the factor only if every product is finite, divides back to the original binary64 value exactly,
and every nonzero product lies strictly between `1e-9` and `1e15`. The factor must retain every row entry, not only the endpoint.
If this is impossible, select `A = -delta` when `-tau <= L < 0`, `B = delta` when `0 < U <= tau`,
or `D = 0` when `0 < L <= tau`, respectively. Normalize the resulting rows by the same checked rule when possible.
Thus `A <= L < 0`, `0 < U <= B <= C` in a lower hinge, and `0 <= D <= L < C` in an upper hinge.
These are enclosing endpoint selections, not rounded endpoint differences. The formulas below are the unscaled rows.

The lower hinge declares binary `z` and continuous segment sources `a in [A,0]`, `b in [0,B]`. It writes:

```text
a + A z >= A
b - B z <= 0
x - a - b = 0
y - b     = 0
```

At `z = 0`, the second row and `b >= 0` force `b = y = 0`, and `x = a <= 0`.
Every original negative source lifts with `a = x`, `b = 0` because `A <= L`.
At `z = 1`, the first row and `a <= 0` force `a = 0`, so `y = b = x >= 0`.
Every original positive source lifts with `a = 0`, `b = x` because `B >= U`.
Both segment sources have finite domains. The separated sources avoid subtracting the almost-equal source and target in a scaled hinge inequality.

The upper hinge declares binary `z` and continuous `q in [0,1]` and writes:

```text
q + z             = 1
y - x            <= 0
y - D q - C z    >= 0
y - x + U z + C q >= C
```

At `z = 0`, `q = 1` and the second and fourth rows force `y = x <= C`.
The third row permits every original `x >= L >= D`.
At `z = 1`, `q = 0` and the third row with `y <= C` forces `y = C`.
The second and fourth rows require `C <= x <= U`. Both branches have the required lift.
The separate complement column avoids constructing `U-C` or `C-L` as a rounded matrix coefficient.

The full hull declares one-hot binary selectors `z0, zm, zh` and continuous sources
`a in [A,0]`, `b in [0,C]`, `d in [0,U]`. It writes:

```text
z0 + zm + zh  = 1
a - A z0     >= 0
b - C zm     <= 0
d - C zh     >= 0
d - U zh     <= 0
x - a - b - d = 0
y - b - C zh  = 0
```

Inactive segment sources are zero. The selected source equals `x`, in its low, middle, or high segment.
The target is respectively zero, `x`, or `C`. Conversely, select a segment containing an original source,
put that source in its segment column, and set the other source columns to zero. All rows and finite domains hold.
At a threshold, both adjoining segments give the same output and hence the same physical projection and score.

When selectors are relaxed, dividing a nonzero segment source by its selector gives a point of that segment.
The linking equalities express a convex combination of these points, and every such combination has the reverse lift.
The lower hinge is the corresponding two-segment hull. The compact upper hinge is its two-segment hull's projection.
For the upper hinge use `sMid = y - C z` and `sHigh = x - y + C z`. Its rows and domains give
`D q <= sMid <= C q` and `C z <= sHigh <= U z`.
Thus without endpoint enlargement the relaxations are the hulls of the clipped original segments.

Endpoint enlargement only extends an existing branch along the same graph. Intersecting with the unchanged
`[L,U]` source domain removes added source values. Integer projection and lifting remain exact, even for subnormal endpoints,
but the relaxation can be weaker than the ideal hull of the original interval. No physical statistic, original source or target
domain, objective, tie, or validation tolerance is enlarged.

Every unscaled number is an endpoint leaf, a safe enclosing endpoint leaf, `C`, zero, one, or an exact unary negation.
Distinct terms refer to distinct columns, so term merging constructs no hidden subtraction.
Checked power-of-two products introduce no rounding error. Multiplying both sides by the same strictly positive factor
preserves the inequality or equality, its feasible set, and its integer and continuous projections.
The clamp therefore has zero coefficient construction error and needs no padded-row proof record or nominal allowance.
The gear-factor neighboring inequalities retain their own existing construction error even when the second clamp is identity.
The cap is fixed at 100 in both production callers. No arbitrary-small-cap or universal large-coefficient theorem is asserted.
Large endpoints and tiny original statistic coefficients remain subject to unchanged matrix-risk and native readback qualification.
Row normalization prevents avoidable auxiliary-envelope expansion. In seeded world 147 the original lower bound
`-4.111155860186957e-13` survives after multiplying the lower-segment row by 4096. Enlarging it first to `-1e-6`
had admitted a near-integral root point with `capped_ergo` about `1e-6`, raising the native bound by about `2e-6`
above the exactly rescored witness. Normalization retains the original range without changing the native tolerances,
the requested objective tolerance, the validator, or the certificate policy.

The source definition `raw_ergo = receiver_ergo + sum_t ergo_t n_t` also permits exact row normalization.
Its preferred factor is `2^10`, reduced when required by the native large-entry threshold and increased when required by a nonzero RHS.
Every coefficient and the RHS must satisfy the same exact round-trip and matrix-window checks.
Normalization applies only when every original statistic coefficient already survives the matrix filter.
An originally filtered statistic coefficient therefore still withholds qualification rather than gaining a new accepted input path.
For any positive factor `s`, the emitted equation `s raw_ergo - sum_t (s ergo_t) n_t = s receiver_ergo`
divides exactly back to the original equation. Column domains, clamp thresholds, objective units, and proof allowances do not change.
This source-row normalization reduces native MIP propagation residuals. It does not assert a new native error bound or relax certificate prerequisites.

Native feasibility tolerances do not turn this exact-real theorem into an exact solver-equality claim. Exact witness validation,
cuts, independent seeds, and every certificate prerequisite remain in force. QED


### 3.3 Lifting (Theorem L)

*Theorem L. On the declared domain, for every accepted request, every node `N` and every `B in F_phys` with `W(B) in N` (all `B` without a
node), `Lambda(B)` satisfies every row and column bound of `M*_N` and of `M^E_N`, and of `lpRelaxedEdges()`, and every cut production
generated (Lemma C).*

*Proof, family by family.*

- **Column bounds.** Counts and edges: Lemma 3. Statistics: Lemma N (the declared domains are exactly those enclosures, `specializeFast.ts:808-834`).
  `capped_ergo` in `[clamp(lo), clamp(hi)]` by monotonicity of the clamp. `gear` in `gearEnclosure` because `capped >= 0` and
  `f_lo <= f <= f_hi` (`proof.ts:196-202`). `ted` in `differenceEnclosure(eff, lineEnclosure)` (`proof.ts:496-498`, `spatial.ts:126-131`)
  because `W` lies in the clipped node. Lots and `price_axis`: Lemma A. `iScale`/`iAdd` (`numeric.ts:44-54`) round each endpoint once and
  move it one ulp outward, which encloses the exact product or sum; `ratEnclosure` rounds exact rationals outward; so `ergo_axis`,
  `total_obj` and the read-through columns contain their values. The read-through domain is `range / 2^k`, exact endpoint by endpoint:
  this is a precondition, and since Revision 1 it is **asserted**, not assumed: `readThroughRange` (`specializeFast.ts:134-140`, used at
  `:1045`) checks the round trip `scaled * 2^k === range` and throws the internal error `INEXACT_READ_THROUGH` otherwise (an underflow below
  about `2^-1022`), and `exactPowerOfTwoProduct` (`:143-149`, used at `:1057`) checks the coefficient `c 2^k` the same way (no overflow, no
  underflow). So a model is built only when the division is exact (review GAP 8a). `tch_t` in
  `[max_a lo_a, max_a hi_a]` because every deviation lies in its own range (`specializeFast.ts:1076-1097`).
- **Base choice.** One base, accessible (R-base).
- **Parentage `in_t`.** Each copy of `t` has exactly one parent slot (R-root, R-cap), whose raw id `rho` has `t in C(rho)` (Corollary 1).
- **Slot capacity and required occupancy.** For a mod-owned `rho`, the physical slots of id `rho` are exactly the slots of the
  `n_owner(rho)` copies of the owner (P1), each holding at most one child (R-cap) and exactly one when required (R-req); summing gives
  `o_rho <= n_owner` (`=` when required). For a root slot `o_rho <= 1` (`= 1` when required). A required slot of an active template is a graph
  slot (Corollary 1), so no required slot is missing from the rows.
- **Presence link.** `z_t = [n_t >= 1]` satisfies `n_t <= U_t z_t` (Lemma 3) and `z_t <= n_t`.
- **Template conflicts.** Every clique of `cliqueCover` is a set of pairwise conflicting templates: the candidates are the common neighbours
  of the seed pair and are filtered to neighbours of every added member (`specializeFast.ts:442-456`). By R-tconf at most one member is
  present.
- **Slot conflicts.** If the blocker `t` is present then `o_rho(B) = 0` (R-sconf, P1: every slot of id `rho` is a slot of the owner's copies;
  the blocker's own host slot included), so the row reads `0 + V_rho <= V_rho`. If absent, `o_rho <= V_rho` because `o_rho <= n_owner <=
  U_owner` and `o_rho <= sum_c max(e_rho_c)` (Lemma 3).
- **Includes.** R-incl; an included id that names no active template cannot be placed (Lemma 2), so the oracle has no build and the
  constant-false row is consistent with `F_phys` empty. A category group matches only through placed (hence active, Lemma 2) templates.
- **Supply cap, lot cover, wallet.** Lemma A.
- **Statistics.** The rows are equalities over binary64 leaves with integer counts: their real values are the oracle's exact sums
  (fromBinary64 of the same leaves; INTERPRETATIONS.md choice 3).
- **Clamps.** Lemma H gives the finite lift and exact integer projection for both calls of the shared `emitClamp`.
  No constructed clamp coefficient or endpoint subtraction requires padding. The enclosing auxiliary segments leave the original
  source and target domains unchanged, and every clamp row passes through the existing `c1_*` or `c2_*` family accounting.
- **Gear.** `f = max(0, 1 + modifier)` exactly (`proof.ts:190-193`, oracle `resolve.ts:267`); the equality row when `f` is a double, else
  the two neighbour rows enclose `f capped`.
- **TED node.** `W(B) in [lo, hi]` satisfies the node rows, where the text has them, exactly (they are rows on the exact weight). Lemma T (section 4.2): the
  line is `<= q` on the clipped node. On an exact line `ted(Lambda(B)) = eff - line(W)`. On a chord `ted(Lambda(B)) := eff - max(0, line(W))`, which satisfies
  both `<=` rows. As `q >= 0`, in both cases `ted(Lambda(B)) >= eff - q(W) = TED(B)`; under Prevent Overswing `TED(B) >= 0` (R-ovs) gives `ted >= 0`.
- **Caps.** `lim_price`: `price_axis = spend <= max_price` (R-price, Lemma A). `lim_min_ergo`: R-ergo on the first clamp
  (INTERPRETATIONS.md choice 8). Recoil: `nakedV (1 + R) <= capV` iff `nakedV R <= capV - nakedV` (any sign of `nakedV`, no division,
  `:888-904`); the vertical coefficient is the leaf itself; the sum coefficient is the nearest double of `nakedV + nakedH`, and the padding
  covers `|coef' - coef| max|R|` (Lemma N bounds `|R|`), so the emitted row holds at the exact `R` (`proof.ts:92-103`). Magazine/sighting:
  the oracle's maximum reaches `L` iff the receiver does or some installed template does (`:909-916`). Weight: exact.
- **MOA.** Lemma M below.
- **Objective rows.** The deviation rows of `M*` hold at `tch_t = max deviation`; those of `M^E` are padded by
  `|c'_a - c_a| B_axis` in the relaxing direction (`proof.ts:320-333`), so they hold too. `obj_def` and the read-through link rows are
  definitions.
- **Constant rows.** A dropped constant-true row says nothing. A constant-false row is only written when the corresponding oracle rule fails
  for every build (includes of inactive ids, a magazine or sighting minimum no active template reaches, a node disjoint from the active
  weight range, a padded row whose variables vanished: since the emitted row relaxes the target, a false emitted constant row has a false
  target), so it never cuts a physical build.

**Lemma M (MOA rows).** *Let `L = max_moa`, `a = [a_lo, a_hi]` the active accuracy enclosure (Lemma N), `P` the active templates with
`coi > 0`. For every `B in F_phys`, every replacement and fallback row holds at `Lambda(B)`; conversely, every point satisfying the rows of
`M*` satisfies R-moa.*

*Proof.* Write `A = A(B)` and `c_t = [coi_t] K > 0`; R-moa is `c_max (1 - A/100) <= L` with `c_max` the largest `c_t` over installed
`t in P`, or `c_0 (1 - A/100) <= L` when none is installed (`stats.ts:53-64`; production `barrels` are exactly the active templates with
positive COI, `:943`, matching the oracle's "any installed item with COI > 0").

- *Big-M validity.* `M_t >= max over A in a of c_t (1 - A/100) - L` (exact need, rounded up, `proof.ts:129-140`). So a replacement row
  with `pres_t = 0`, or with a present strictly larger barrel (dominance terms add at least `M_t`), reduces to
  `(c_t/100) A >= c_t - L - M_t`, true on `a`. Same for the fallback row with a barrel present (`M_fb` for `c_0`).
- *Binding rows.* With `pres_t = 1` and no strictly larger barrel present, the row is `(c_t/100) A >= c_t - L`, i.e.
  `c_t (1 - A/100) <= L`. With no barrel present the fallback is `c_0 (1 - A/100) <= L`.
- *Dominance mode.* The binding rows are exactly those of the installed barrels of maximal COI (equal COIs bind together and are identical),
  plus the fallback when none is installed: this is R-moa, in both directions.
- *Plain mode* (no dominance terms) is written only when not (`different` and `L < 0` and `a_hi > 100`). It binds the row of every installed
  barrel. Lifting: if all installed barrels have the same COI, the rows coincide with R-moa; if `A <= 100` (implied by `a_hi <= 100`,
  Lemma N), `1 - A/100 >= 0` and `c_t (1 - A/100) <= c_max (1 - A/100) <= L`; if `L >= 0` and `A > 100`, every `c_t (1 - A/100) < 0 <= L`.
  Projection: the rows include the one of the largest installed barrel, so R-moa holds.
- *Padding.* Only the `c/100` coefficient is constructed (the target uses the emitted `M`), and the padding covers
  `|c'/100 - c/100| max|A|` (`proof.ts:157-159`, `:172-174`), so the emitted rows hold wherever the target rows do. A zero intrinsic COI
  gives a fallback row `M_fb sum pres_b >= -L` (or a constant row), which states "some barrel, or `L >= 0`", as R-moa does with
  `c_0 = 0`. QED

This closes the research report's one deviation (section 5.7): the certified model never relies on the guard (C3), it states the oracle's rule.

### 3.4 Projection (Theorem P) and exactness (Theorem E)

**Lemma D (decoder).** *Let `E = (base, e)` be integers such that exactly one base is 1 and, with `n_t := sum_{rho: t in C(rho)} e_{rho,t}`,
every slot/required row and every edge bound holds. Then `placeGreedily` (`src/solver/physical/decodeFast.ts:99-124`) consumes every count
and returns a tree `T in TT` with `sigma(T) = E`; it satisfies R-id, R-root, R-slot, R-cap, R-anc and R-req.*

*Proof.* Process instances breadth first. Claim by induction along `topological`: template `t` receives exactly `n_t` instances and every
slot of `t` has all its counts consumed. The receiver has one instance; a root slot's counts sum to at most 1 (its row, or the column bound
`min(1, U_c) <= 1` when an optional root slot has a single candidate and no row), so the receiver consumes them. For `t` later in the order,
every slot holding `t` belongs to an earlier template (the order is topological, every edge `u -> t` has `u` earlier), whose counts were all
consumed, so `t` received `sum e_{rho,t} = n_t` instances. Each instance takes one child per slot while the slot's remaining count is
positive; after the `n_t` instances of the owner, `min(n_t, sum_c e_{rho,c}) = sum_c e_{rho,c}` children were taken (the slot row), so the
counts of `t`'s slots are consumed. Termination: each step consumes a count. Structure: one child per (instance, slot) (R-cap); the child's
template is in `C(rho)`, a subset of the retained allowlist of `rho`, and `rho` is a slot of the instance's template (P1) (R-slot); a required
slot has `sum_c e = n_owner` (or `= 1` at the root), so each of the `n_owner` instances takes one (R-req; every required slot of an active
template is a graph slot, Corollary 1); ids are `parent/slot:item` and unique (R-id); every instance is created under an existing one (R-root);
no template repeats on a root path because `H` is acyclic (R-anc). `sigma(T) = E` because every count was consumed exactly. QED

**Theorem P (projection).** *For every integer point `x` of `M^E_N` (exact real feasibility), `decodeFast(x)` is defined and returns a build
`T` with `sigma(T) = (base(x), e(x))`, `n(T) = n(x)`, such that `T` satisfies every oracle rule except R-rec, R-moa and R-ovs, which hold up
to the padding of their rows (and, for R-ovs, up to the gear and penalty-line relaxation of section 4.2). For an integer point of `M*_N`
on a node whose line is `q` itself (`hi <= 3`), and for a request that reads no TED, `T in F_phys`.*

*Proof.* `in_t` gives `n(x) = n(E)`, so Lemma D applies. Templates of `T` are active (edges only lead to active templates), so R-excl holds
and no template has `supply = none`. R-base: the base column ranges over accessible bases. R-tconf: every conflict pair of active templates
lies in some clique (every pair is seeded if uncovered, `specializeFast.ts:439-458`) and `pres_t = [n_t >= 1]` (presence link or `n_t`
binary); pairs with the receiver are masked; an inactive side is never present. R-self: `U_t = 1` for a self-listing template
(`templateGraph.ts:161`). R-sconf: `o_rho(T) = sum_c e_rho_c`, and the row with `pres_t = 1` forces it to 0; a blocked raw id that is no
graph slot has no active candidate, so its occupancy is 0. R-incl: the rows. R-qcap: `supcap`. R-price: Lemma A (`spend <= price_axis <=
max_price`). R-ergo, R-mag, R-sight, R-weight: exact rows on exact sums. R-rec, R-moa: the rows of `M*` are the rules exactly (Lemma M); the
emitted rows relax them by their allowance. R-ovs: `ted >= 0` with `ted = eff - line(W) >= TED`, exact when the line is `q` and `f` is a
double. QED

**Theorem E (exactness of the target model).** *For a request that reads no TED, `pi(F_int(M*)) = pi(F_phys)`, `F_int(M*)` is empty iff
`F_phys` is, and for every `B in F_phys`,
`max { obj*(x) : x in F_int(M*), pi(Decode(x)) = pi(B) } = score(B)`. The same holds node by node for a TED request on a node with
`hi <= 3` and a double gear factor. On any other TED node the model's objective is an upper bound per projection (section 4.2).*

*Proof.* `subseteq` and the emptiness equivalence: Theorems L and P. Objective: at `Lambda(B)`, `obj* = score(B)` (the axes are the exact
coordinates, `tch_t` the exact maximum deviation, `price_axis = spend`). For any `x` with the same projection, `ergo_axis` and `rec_axis` are
determined by `n` (the clamp rows determine `capped` up to the boundary, where both regimes give the same value), `price_axis >= spend`
(Lemma A) with a nonpositive coefficient (`-p/1000` or `-0.01 c_p`, `c_p >= 0`), and `tch_t >= ` every active deviation, each nondecreasing
in `price_axis`, with coefficient `-1`; so `obj*(x) <= score(B)`. QED

**Lemma F (validity factors through the signature).** *If `T, T'` are structurally legal (R-id to R-req) and `sigma(T) = sigma(T')`, then
`T in F_phys` iff `T' in F_phys`, and `score(T) = score(T')`.*

*Proof.* Every non-structural rule is a function of the base, the multiset `n` and the raw-id occupancies `o_rho`: R-base (base), R-tconf,
R-self, R-excl, R-incl (`n`), R-sconf (presence of the blocker and `o_rho`), R-qcap and R-price (`acquire` prices each item's deficit from
its count; the per-occurrence allocation order changes labels, not costs: `acquisition.ts:241-315`), R-ergo, R-rec, R-mag, R-sight,
R-weight, R-moa, R-ovs and the score (sums and maxima over the multiset). The signature determines all three. QED

---

## 4. Objective equality, numerics and the TED search

### 4.1 Scaled coefficients and the frame error

The LP objective is in the oracle's frame (`ObjectiveMeta.toOracle = { scale: 1, offset: 0 }`, `specialize.ts:104-105`). `planObjective`
(`proof.ts:297-359`) computes each axis coefficient's exact target (`e/10`, `-r`, `-p/1000`; or `0.01 c_e`, `-0.01 c_r`, `-0.01 c_p` with the
exact `c_a` of `proof.ts:275-291`, identical to `score.ts:46-61`), emits the nearest double, and accumulates

    frameError = roundUp( sum_j |c'_j - c_j| max(|lo_j|, |hi_j|) )

over the axis column domains. An axis whose coefficient HiGHS would filter is read through `axis_n = axis / 2^k` with the exact coefficient
`c' 2^k` (`proof.ts:378-392`, `specializeFast.ts:1040-1062`): the objective function is unchanged. If no `k <= 40` works, `withheld` is set and
every solve is unqualified (`nativeProof.ts:92`).

**Lemma O.** *For every point `x` whose axis columns lie in their domains, `|obj^E(x) - obj*(x)| <= frameError`, where `obj^E` and `obj*`
use the same `tch_t`. Hence `obj^E(Lambda(B)) >= score(B) - frameError` for every `B in F_phys` in the node, and also on TED nodes (where
`obj*(Lambda(B)) >= score(B)` because `ted >= TED`).*

*Proof.* Both are linear in the axes with the same `-tch_t`; the difference is `sum_j (c'_j - c_j) axis_j`. The deviation rows of `M^E` are
padded (Theorem L), so `Lambda(B)` with `tch_t` at the exact maximum deviation is feasible in `M^E`. QED

The constants: `K = 1000000/29089` is an exact rational in the proof layer (`proof.ts:54-56`) and in the oracle (`constants.ts`);
both clamps are over `[0, 100]` in the code (`specialize.ts`, `ERGO_CLAMP_MAX`) and the oracle (`constants.ts`).
The 2026-10-18 amendment to ADR 0007 records these current units while preserving its historical scaled planning formulas.

The incumbent is scored from the validator's exact rational statistics (`exactObjectiveScore`, `proof.ts:418-431`, the same formula as
`score.ts:63-81` with the same resolved weights, `solvePrecise.ts:779`), never from solver values; its enclosure
`[roundDown(s), roundUp(s)]` gives the published lower bound (`proof.ts:443-445`).

### 4.2 The TED spatial search

**Lemma T (per-node penalty lines).** *For every node `[lo, hi]` and its clipped interval `[lo', hi']`, the line `l` the model uses satisfies
`l(W) <= q(W)` for every real `W in [lo', hi']`.*

*Proof* (`spatial.ts:81-107`). `hi' <= 3`: `l = 0 = q`. `lo' = hi'`: `l` = the largest double `<= q(lo')`. `lo' < 3 < hi'`: `l = 0 <= q`.
`3 <= lo' < hi'`: `q(W) = 100 - 300/W` is concave on `[3, inf)` (`q'' = -600/W^3 < 0`), so the exact chord lies below `q`; the emitted slope is
the nearest double of the exact slope, and the emitted intercept is the largest double such that the emitted line is at or below the exact
chord at both ends (`:97-101`, exact rationals); a line below the chord at both ends is below it in between. A supplied line is checked in
exact arithmetic at the ends and at 3 kg (`spatial.ts:113-120`, `specialize.ts:128-134`): on each piece `l - q` is convex, so its maximum
is at an end. QED (Since section 19, `lo' < 3 < hi'` uses the chord of `[3, hi']`, which is negative below 3 kg and so `<= q` there too.)

Consequences: on every node the model's `ted` is at least the exact TED of the build (Theorem L), so the node's optimum (and any qualified
bound of it) bounds the best exact score in the node, and Prevent Overswing is relaxed, never tightened. A *singleton* node (`lo = hi`) and
a node within the free region are `exact` (`spatial.ts:83-90`): the line is `q` up to `shift` (at most one ulp of `q`), so a qualified bound
there exceeds the node optimum by at most `gain x shift` (`specializeFast.ts:1108-1119`), which only makes the bound more conservative. The
`shift` and the gear-neighbour error are reported but need not be added to any bound, because both act in the relaxing direction.

**Node cover.** The root is the active weight range clipped by `max_weight` (until section 19 it was also split at 3 kg; `rootInterval`); a split gives
the two closed halves `[lo, p]`, `[p, hi]` (`search.ts:189-197`). Every `B in F_phys` has `W(B)` in the active range (Lemma N) and
`W(B) <= max_weight` when capped, so `W(B)` lies in the root and, after every split, in some child: the leaves of the search tree cover
`F_phys` at every moment.

**Proposition F1 (the split-only shortcut is sound and issues nothing).** *Owner decision F1 (2026-10-12): when the first opinion of an inexact
node is a qualified Optimal with no verified build, no rejected point and a split point `p`, and (with an incumbent `I`) its proved bound
`U` satisfies `U - score(I) > tau` (`leadsOnlyToSplit`, `solvePrecise.ts:468-473`, applied by `splitOnly`, `:786-790`, at `:768`, `:826` and
`:881`), the node is returned as the evaluation `split` without a second opinion. Then (i) the node cover is preserved, (ii) the evaluation
contributes no bound, prunes no region and certifies nothing, and (iii) every certificate still rests only on settled verdicts.*

*Proof.* (i) The search handles `split` in one place (`search.ts:341-352`): it splits the node's interval at `p` (clamped) into the two
closed halves `[lo, p']`, `[p', hi]` (`splitInterval`, `:186-194`), which cover the node, and pushes both live; when the interval cannot be
split it pushes the node itself back live and stops (the resolution reason). In both cases every `B` of the node lies in a live node, so
nothing is discarded. (ii) The branch never reads `evaluation.evidence` (Precise sets `evidence: null` anyway, `:789`, and `evaluate`
nulls the evidence of every non-`solved` verdict, `:800-802`); a candidate, which a `split` carries only when `withKept` adds a build
verified by another solve of the node, updates the incumbent like any verified build (`search.ts:337-340`). Each child is created with the
node's OWN bound (`node.bound`), which is the parent's settled bound or unknown, never `U`. It neither fathoms (no `withinTolerance` test,
no join into `fathomed`) nor marks anything infeasible, and the search cannot complete while the children are live. So no published bound,
gap, emptiness or certificate depends on the single solve. (iii) A certificate (optimality or emptiness) needs the search to complete (`:393`), i.e. every node to be
closed as `infeasible` or `solved`, each by a settled verdict (or an exact `provedEmpty`); a `split` closes nothing, so it can only add live
nodes that must themselves be closed that way. The guard in `leadsOnlyToSplit` keeps the full decision-5a rule exactly where the single
solve would have closed the node: a first opinion whose own bound is within `tau` of the incumbent (or has no proved bound while an
incumbent exists) is confirmed as before. When the guard passes, `U - score(I) > tau`, and a settled verdict's bound is the LARGEST
qualified bound of its opinions (`solvePrecise.ts:432-438`), hence `>= U`: had the node been confirmed and settled, it would not have been
within `tau` and would have been split (`search.ts:362-375`), with children inheriting a bound instead of the parent's. The shortcut only
drops that settled bound from the children. QED

The shortcut can make a search split where the confirmed bound would have been within `tau` of a LATER incumbent (the incumbent can improve
after the node was handed out); the children are then solved again, which costs time and loses nothing. It never runs on an exact node
(where a `solved` verdict closes the node and is certificate-bearing) or on a root without an interval.

**Proposition F1' (the shortcut with a witness, owner 2026-10-13).** *Production's rule (`PRECISE_SPLIT_SHORTCUT = 'witness'`,
`leadsOnlyToSplit`, `solvePrecise.ts:562-581`, applied by `splitOnly`, `:998-1003`, at `:978`, `:1045` and `:1100`) also returns `split` without a
second opinion when the first opinion `o` of an inexact node `N` with interval `[lo, hi]` is a qualified Optimal with no rejected point and a
split point `p`, possibly WITH a verified build `B_o`, provided (a) `splitInterval([lo, hi], p)` is not `null`, and (b) `o` has a proved bound
`U` with `U - R > tau`, where `R` is the largest exact score among the incumbent `I` handed out with the node (`SearchNode.incumbentExact`), `B_o`
and every other verified build `K` the evaluation hands the search (the build `withKept` adds from the relaxed try, passed as `others` at `:1100`);
with no incumbent and no build the condition holds vacuously (as in F1). The evaluation carries `B_o` as its candidate (`:1002`). A MOA floor query
(`stopAtFirstWitness` or `nativeStop`) uses the 2026-10-12 rule (`:992`). Then (i), (ii) and (iii) of Proposition F1 hold, and additionally
(iv) every build the evaluation carries is a valid witness, and (v) no value of `U`, right or wrong, can make the shortcut prune, fathom,
certify or publish anything.*

*Proof.* (i) By (a) the search's `split` branch (`search.ts:352-363`) always takes the two closed halves, never the resolution stop, so the
node is replaced by two live nodes that cover it. (ii) As in F1: the branch never reads `evidence` (it is `null` at the source and nulled again in
`evaluate`, `solvePrecise.ts:1021`), and both children are created with `node.bound`, the node's settled-or-unknown inherited bound, never `U`.
(iii) As in F1: `split` closes no node, and a certificate needs every node closed by a settled verdict or an exact `provedEmpty`. (iv) `B_o`
and `K` passed the independent validator and carry the exact rational score of the validator's statistics (`judge`, Theorem S.1, A-VAL
soundness); whether the solve that produced a point was right, wrong or unconfirmed is irrelevant to a validated build, so the search may add
it to the incumbent like any other (`search.ts:348-351`, BEFORE the `split` branch). The published lower bound is the downward enclosure of
the incumbent's exact score and stays `<= OPT`. (v) The decision-5a defect is a wrong Optimal whose bound may be wrong in either direction.
If `U` is too high (above the best score in `N`), the shortcut splits `N`, which is sound by (i) to (iii) for any `U`: splitting needs no
correct bound. If `U` is too low and still `U - R > tau`, the same holds. If `U` is too low with `U - R <= tau` (or `U` is unproved), condition
(b) fails and the full decision-5a rule runs: a second opinion with another seed, a third on disagreement, and a settled bound equal to the
LARGEST qualified bound among the opinions (`settleOpinions`, `:511-542`), so the low `U` can neither fathom the node nor enter a bound. In
every case the only use of `U` is the comparison in (b), and both outcomes of it are sound.

*What the rule keeps of the 2026-10-12 decision.* The search updates the incumbent with the evaluation's candidates before it decides, so when
it reaches the `split` branch the incumbent's exact score is `max(score(I), score(B_o), score(K)) = R` (the candidate the search receives is the
better of `B_o` and `K`, `withKept`). Had the node been confirmed and settled, its bound `S` would be `>= U > R + tau` (the largest qualified
bound), so it would not have been within `tau` of the updated incumbent and the search would have split it (`search.ts:373-387`), the
children inheriting `min(node.bound, S)` instead of `node.bound`; had it not settled, the search would have stopped (unresolved). So the rule
fires only where the full rule would split or stop, never where it would fathom (b), close an exact node, certify emptiness (the opinion is an
Optimal with a point, which blocks impossible, G2) or stop at the resolution limit (a). The cost side is the same as F1's: a child without
the parent's settled bound cannot be fathomed by a later incumbent before it is evaluated (measured: `docs/stage3/split-shortcut.md`).
Theorem S is unaffected: its proof uses the node cover, the settled origin of every bound, the validated incumbent and the closure condition
of `completed`, and F1' preserves each. QED

**Certified optimality transfers.** The search (`search.ts:278-406`) keeps every node either live (its inherited bound), closed as
`infeasible`, closed as `solved` (exact, or within `tau` of the incumbent: `:373-380`, `:292-302`), the latter two contributing their bound
to `fathomed`, or replaced by its two live halves (`split`, Proposition F1, `:352-363`). The global upper bound is `join(incumbent, fathomed, live)` (`:309-318`), an unknown bound absorbing (`:161-166`).
`certified` requires no stop and `UB - score(incumbent) <= tau` on exact rationals (`:404`). By the node cover and Theorem B below, each
closed-solved or live node's bound is at least the best exact score in it, and an infeasible node holds no build (Theorem I); hence
`UB >= OPT`, and certified implies `score(incumbent) >= OPT - tau`.

---

## 5. Bounds

### Theorem B (node bounds)

*Let a node evaluation carry `BoundEvidence` that is qualified, with native dual bound `D` (`nativeProof.ts:160-170`). Under A1 (section
9.2), `UB_N = [D] + [frameError]` (exact, `proof.ts:470-475`) is at least `max { score(B) : B in F_phys, W(B) in N }`.*

*Proof.* Qualification (`nativeProof.ts:85-153`) requires: the parsed model equals the emitted text bit for bit (rows, bounds, objective,
integrality, coefficients; a filtered coefficient is a difference), every padded row's parsed right-hand side dominates its exact need, the
declared tolerances and matrix thresholds are in force, presolve is off, and no proof input was withheld. So the parsed model is `M^E_N`
(with the solved text's cuts, or its relaxed-edge variant). Every `B` in the node lifts to a point of it (Theorem L; Lemma C for cuts;
the relaxed text contains the integer text). By A1, `D >= max obj^E >= obj^E(Lambda(B)) >= score(B) - frameError` (Lemma O). QED

The search turns this into node bounds in one place (`search.ts:146-150`: the tighter of the parent's bound and the proved one; unqualified
evidence leaves the parent's bound, unknown at a root) and composes them in one place (`:161-166`, `:309-318`). Since Revision 1 only a
**settled** verdict reaches that place with evidence: `evaluate` replaces the evidence of every `unresolved`, `failed` or `split` evaluation
by `null` (`solvePrecise.ts:1019-1021`), and `settleOpinions` returns `null` evidence whenever it does not settle (`:540-541`). So every node
bound, and therefore every published upper bound and gap, is a maximum of bounds each backed by two agreeing qualified solves (A1 and A3),
or unknown (G1 closed, below). Published values are enclosed
upward (`boundToNumber`, `ratRoundUp`), the gap is `roundUp(UB - score)` (`search.ts:312-316`), and an unknown bound travels as `null`
(`search.ts:255-261`). The published lower bound is `roundDown(score(incumbent)) <= score(incumbent) <= OPT`.

### What the native assumptions cover, and what they do not

- **Decision 4 (arithmetic noise).** A1 is assumed, but HiGHS's node LP solves are floating point and the pinned build exports no node duals,
  so the dual bound can fall below the exact maximum by an unbounded (observed: up to `5e-12` absolute) amount. Nothing is added for it. The
  certified statement is therefore exactly: `OPT <= UB + eps_native`, with `eps_native` assumed zero and observed tiny
  (`NATIVE_FRAME.assumptions[0]`, `nativeProof.ts:44`).
- **Decision 5b (two-sided integrality shift).** With integrality tolerance `1e-7`, HiGHS may accept a point within `1e-7` of integral and
  close the search with a dual bound *below* the exact optimum by up to (objective sensitivity of the column) x `1e-7`; observed once
  (`1.1e-5`). This is a known deviation from A1, accepted by the owner (`nativeProof.ts:47`). It is not detected unless a verified build of the
  same node beats the bound.
- **The bound sanity guard is sound but not complete, and is not part of the proof.** `judge` withholds a qualified bound that a build verified
  in the same solve beats, by its score in the node's model (section 19), by more than `max(tau, 1e-9 max(1, |bound|))` (`solvePrecise.ts:792-802`). It can only remove bounds (making the
  result less certified), so it cannot make a bound unsound. It detects only shortfalls that a verified build of the same node exposes, and
  its threshold scales with the request tolerance (with a loose `tau` it accepts large shortfalls). **GAP G8 (documentation):** the code
  comment calls it "a sanity guard on the proof inputs, not an allowance"; that is right, and nothing in the proof may lean on it.
- **Decision 5a (second opinion).** A certificate-bearing node verdict (a qualified Optimal whose bound enters a certified gap, or a qualified
  Infeasible) is settled only by two agreeing qualified solves with different seeds, a third on disagreement (`solvePrecise.ts:490-581`,
  `:886-926`); the settled bound is the *largest* qualified bound among all the node's opinions (`:513-519`), so a disagreeing lower bound
  never wins. The assumption is that two agreeing solves are not wrong the same way (A3).
- **Retry seeds, never throw.** An inconclusive solve (`SolveError`, `PresolveError`, `PostsolveError`) is no opinion (`nativeSolve.ts:179-181`,
  `solvePrecise.ts:868-879`, `:904-911`); running out of seeds leaves the node unresolved (no certificate). This affects completeness only.
- **Limit-stopped solves.** `boundEvidenceOf` takes the MIP dual bound of any qualified solve, including a time- or solution-limited one
  (`nativeProof.ts:162-164`). Since Revision 1 such a bound never reaches the search: a limit stop is no verdict, so it never settles a node,
  and its node keeps only its inherited bound (G1). Its evidence is still read for one purpose: a qualified limit stop that returned a primal
  point blocks an Infeasible settlement (G2).

**G1 (closed in Revision 1, owner decision "Only checked bounds", 2026-10-12).** Before Revision 1 a node that stopped unresolved or failed
could keep the qualified bound of a *single* solve, and that bound was published as `upper_bound` (and gap) of a `feasible` or `incomplete`
result, resting on A1 alone. The sources were (review finding 4 added the last two):

1. a limit-stopped first opinion (`unconfirmed`, `solvePrecise.ts:929-937`, reached at `:1099` and, for the relaxed text, `:1047`);
2. a second or third opinion that times out, stops on a limit or is not qualified, after a qualified Optimal, and an unresolved disagreement
   (`:914-915`, then `settleOpinions`, `:540-541`);
3. the relaxed first try's bound carried through the fallback into `relaxationAgrees` (`relaxedUncut`, `:1049`; the veto return, `:961`) and
   the unresolved return of `relaxationAgrees` (`:984-988`);
4. `failed` evaluations, which carried the rejected solve's dual bound (`failed`, `:939-941`, reached at `:1093`, `:1098` and `:1058`);
5. the `stopAtFirstWitness` short-circuit of a MOA floor query (`:891-898`).

Each now carries `evidence: null` at its source, and `evaluate` enforces the rule once for every verdict other than `solved`
(`:1019-1021`). A node without a settled verdict therefore keeps its inherited bound: the settled bound of its parent, or unknown at a root.
Because `joinBounds` makes an unknown bound absorbing (`search.ts:161-166`), a search that stops with such a node live publishes **no**
finite upper bound and no gap (`null` on the wire, `transportedBounds`, `:255-261`): this is explicit and intended. The lower bound (the
verified incumbent) is still published. The result Details show an unknown bound as "unknown", never as a number
(`components/common/ResultStatus.tsx:79-96`, `resultView.ts:228-235`). Explore rows and Gunsmith results take their bounds from the same
summary (`solver.ts:349-356`); the MOA floor publishes no upper bound (its `hi` is a validated witness and its `lo` a settled qualified
emptiness, `moaFloor.ts:272-279`).

### What is not proved

- The correctness of HiGHS (dual bounds, Infeasible verdicts, primal feasibility within tolerances). Every use is behind A1-A4.
- That the strict LP reader (`parseLpText`) and `compareReadback` implement model equality, and that the readback is the model that was solved
  (`NATIVE_FRAME.assumptions[1]`).
- That the production validator agrees with the oracle (A-VAL), and that the data transport is faithful (A-DATA).
- Termination within the deadline, and completeness of any certificate (sections 6 and 7 state the conditions).

---

## 6. Infeasibility

### Theorem I (soundness)

*Under A2-A4 (and with no assumption at all in case (a) and case (b).1), if `solvePrecise` returns `kind: 'empty'`, then `F_phys = empty`.*

*Proof.* `kind: 'empty'` arises in two ways.

(a) `domain.empty` (`solvePrecise.ts:614-619`): a root required slot with no viable candidate (`domain.ts:258-268`); before section 15
also "no accessible base".
By Lemma 2 a physical build would make the domain nonempty. Exact, no native call.

(b) The spatial search completed with no incumbent and nothing fathomed (`search.ts:403`): every leaf node was closed `infeasible`. By the
node cover, it suffices that each `infeasible` verdict implies the node holds no physical build. The verdict comes only from:

1. `model.provedEmpty` (`solvePrecise.ts:1007-1010`): a constant false row; such rows are implied by the oracle's rules for every build of
   the node (Theorem L, constant rows), so the node is empty. Exact.
2. The relaxed-edge text settled Infeasible by two agreeing qualified verdicts with no verified build among the opinions: in the
   relaxed-first try (`:1042-1043`) or in `relaxationAgrees` (`:964-972`). The relaxed text contains `Lambda(B)` for every `B` in the node and
   every cut is satisfied by it (Theorem L, Lemma C). Under A4 the relaxed text has no real feasible point, so no `B` exists.
3. An integer text with no edge column settled Infeasible (`:957`). Its relaxed text is the same text, so no independent relaxation check
   exists: the verdict rests on **A3 alone** (two agreeing qualified solves of an integer text), not on an independent A4 check (review
   GAP 8b). This matters only for edge-free models, which are trivial (no graph slot, a base choice only); the 2026-10-12 defect that motivated
   "relaxation must agree" was an integer text WITH edges.

An integer-text Infeasible never becomes a node verdict by itself: `evaluateNative` passes it to `relaxationAgrees` (`:1102-1108`), which
returns `infeasible` only in cases 2 and 3 above; a known relaxed point or a verified build vetoes it (`:958-962`, `:1107`). `withKept` never
changes an infeasible verdict (`:1066`). QED

For a MOA-dependent request the same emptiness is reported as model-relative (`incomplete` / `Provisional MOA model infeasible`); the
statement proved is the same, relative to the provisional MOA model that the oracle also uses.

**G2 (closed in Revision 1, owner decision "A found point blocks impossible", 2026-10-12).** Before Revision 1 `settleOpinions` settled
Infeasible on two qualified Infeasible opinions even when a third qualified opinion had returned a primal point without a verified build (a
fractional relaxed point, a point rejected only for overswinging on an inexact node, a rejected boundary point), on the relaxed **and** on the
integer text (review finding 5); `Opinion.point` was computed (`judge`, `solvePrecise.ts:752`, returned at `:753`, `:761`, `:803`, `:811`,
`:817`) and read nowhere. Now `foundPoint` (`:487`) is true for every opinion with verdict `optimal` (which always has a point) and for every
other opinion whose solve was qualified and returned a point (a qualified limit stop with a point), and `settleOpinions` settles Infeasible
only when no opinion has a verified build and none has a found point (`:533-535`); otherwise the node is unresolved with
`Required proof prerequisite unavailable` and no bound (G1). This applies to every text `settleOpinions` judges: the relaxed-first try
(`:1043`), the integer text (`:1102`) and `relaxationAgrees` (`:967`). A point that validates is already a candidate (a rescue); an unqualified
point proves nothing and does not block. Infeasibility therefore needs, among at most three qualified opinions, two Infeasible verdicts and
no point at all, a strictly stronger condition than A3 requires. Unit test: `settleOpinions([infeasible, optimal-with-point, infeasible])` is
unresolved (`tests/physical/solvePrecise.secondOpinion.test.ts`), and end to end the same sequence on a relaxed text leaves the request
`incomplete`.

### Completeness (what makes a certified infeasibility reachable)

The converse "`F_phys` empty implies certified infeasible" is **not** proved and is false in general. What can be proved:

*Proposition I'. If `F_phys` is empty and the emitted node models have no integer point (in exact arithmetic), and the native solver
answers correctly within the deadline with two agreeing seeds, then production reports `empty`.* By Lemma TU (section 7) the uncut
relaxed-edge text then has no point either, so the relaxed-first try (`:1042-1043`) settles Infeasible on every node and the search completes
empty.

**GAP G3 (affects completeness only).** `F_phys` empty does not imply that `M^E` has no integer point: `M^E` is an outer relaxation, so a
build that violates an exact recoil or MOA cap by less than its padding, or an overswinging build on a relaxed node, is a model point. Such
points are decoded, rejected by the validator and cut out (Lemma C); after the cuts the integer text may be infeasible while the relaxed text
with the same cuts keeps a fractional point (cut rows break total unimodularity), and `relaxationAgrees` then vetoes the infeasibility
(`:980-988`). The node also fails after `MAX_REJECTIONS_PER_NODE = 16` rejections (`:394`, `:1092-1093`), and six seeds can run out
(`:410`). One more source of rejections (review GAP 7): `model.exact` is also true on a node whose gear factor is not a double (it ignores
the gear neighbours, `specializeFast.ts:1331`), so under Prevent Overswing an overswinging optimum of such an "exact" node is not a split
point but a rejection, and is cut (`solvePrecise.ts:808-817`). The cut is valid (TED is a function of the signature, Lemma F), but such a
node can exhaust the 16 rejections and fail. In all these cases the result is `incomplete`, never a wrong certificate. *To close (if wanted):* an exact infeasibility proof for
the residual boundary region (e.g. solving the target model `M*` with exact arithmetic on the cut region), out of scope for Stage 3.

---

## 7. Relaxed-first edges

### Lemma TU (the slot assignment is a flow)

*Fix integer values of every column except the edge counts. In a text without cuts, the set of edge vectors `e` that satisfy every row is
a polytope with integral vertices. Consequently, the uncut relaxed-edge text is feasible iff the uncut integer text is, and both have the
same optimal value.*

*Proof.* Edge columns occur only in `in_t` (coefficient `-1`, one row per child template), in the slot or required row of their raw id
(`+1`), and in the slot-conflict rows of their raw id (`+1`) (`specializeFast.ts:698-746`; no statistic, cap, MOA, objective or node row
reads an edge, `:798-1131`). With the other columns fixed these rows read: for each template `t`, `sum_rho e_rho_t = n_t`; for each graph slot
`rho`, `sum_c e_rho_c (<= | =) n_owner` (or 1); for each blocker, `sum_c e_rho_c <= V_rho (1 - pres_t)`; and `0 <= e <= max`. The matrix
has one template-block row and a set of identical slot-block rows per column: the incidence matrix of a bipartite graph with duplicated
rows, plus column bounds, which is totally unimodular (duplicated rows add no new square submatrix with nonzero determinant). The
right-hand sides are integers (counts, binaries, `V_rho`, column bounds). So the polytope is integral, and a nonempty bounded one has an
integral vertex. The objective does not read `e`. QED

Lemma TU is used only for completeness and tightness (Proposition I', Theorem R.2 "nothing is lost", R.3, the R.4 veto rationale and the G2
motivation). No soundness step depends on it: soundness of the relaxed-first path needs only that the relaxed text is a relaxation (R.1).

### Theorem R (relaxed-first preserves every certificate)

1. *The relaxed text is a relaxation.* `toStringRelaxing` only drops integrality markers of the edge columns and keeps their declared bounds
   (`lpText.ts:150-153`). Its qualified dual bound is therefore an upper bound of the integer text's maximum and, by Theorem B, of the node's
   best exact score.
2. *An integral relaxed optimum is an optimum of the integer text.* If every edge of the relaxed point is within `1e-9` of an integer
   (`solvePrecise.ts:756-762`), the point satisfies the integer text within the native tolerances; its value equals the relaxed optimum, which
   is at least the integer optimum, so it is an integer optimum. Its decoded build is validated exactly and scored exactly
   (`:763-805`), and the node is settled by the second opinion on the relaxed text (`:1044`), whose bound is the relaxed bound (item 1).
   Lemma TU adds that, without cuts, the relaxed optimum value *equals* the integer optimum value, so nothing is lost in bound tightness.
3. *An infeasible relaxed text certifies the node empty* (Theorem I, case 2); by Lemma TU this loses nothing without cuts.
4. *The fallback preserves certificates.* A fractional or rejected relaxed point, or a stop, falls back to the integer text (`:1047-1062`); what
   the relaxed try verified (a build, an observed failure) is kept (`kept`, `withKept`, `:1033`, `:1065-1076`), and its bound is not used for the
   integer evaluation's settlement, nor, since Revision 1, as node evidence on the veto path (G1: `relaxedUncut` is a flag, `:1049`). An integer-text Infeasible after a relaxed point is vetoed (`:1107`): by Lemma TU the two native answers
   contradict each other, so refusing to certify is the correct conservative choice.

### Lemma C (cuts lose no physical build)

*Let the integer text of a node return a qualified point `x` whose rounded decision vector `E = (base, e)` decodes to a rejected build, or
does not decode (`decoded.ok === false`), and let the cut `integerNoGood(E)` be added (`solvePrecise.ts:1088-1097`). Then no `B in F_phys` has
`sigma(B) = E`, and every point of the text other than those with decision vector `E` still satisfies the cut.*

*Proof.* The cut excludes exactly the integer decision vector `E` (`fastCut.ts:44-83`: a column at a bound contributes its deviation, an
interior column two indicator binaries whose rows force `x_j >= E_j + 1` or `x_j <= E_j - 1`; any other integer vector reaches 1). Both the
cut and `decodeFast` round with `Math.round` (`decodeFast.ts:40`, `fastCut.ts:53`), so they see the same `E`. Suppose `B in F_phys` with
`sigma(B) = E`. Then `E` with `n(E) = n(B)` satisfies the structural rows (Theorem L), so `decodeFast(E)` succeeds (Lemma D) with a tree `T`,
`sigma(T) = E`. By Lemma F, `T in F_phys`, so the validator accepts it (A-VAL, completeness direction: the production validator rejects no
build the oracle accepts; A-VAL is used here exactly in its restated scope, since `decodeFast` produces a build with path-derived instance
ids and no claimed spend or provenance, `decodeFast.ts:1-21`). This contradicts the rejection. Points rejected *only* for overswinging on an inexact node are not cut
(`solvePrecise.ts:808-813`): they refine the node instead. QED

`Lambda(B)` for a valid `B` therefore satisfies every cut (its decision vector differs from every cut vector), including in the relaxed text
with cuts (`appendCuts` keeps the cut binaries binary, `fastCut.ts:86-102`).

Note: Lemma C uses the validator in the *completeness* direction (accepting every oracle-valid build). If the production validator wrongly
rejected a valid build, a cut could remove a physical build, and a later "infeasible" or a bound could be wrong. This is why A-VAL is stated
in both directions (section 9.1). It is stated only for builds with path-derived instance ids and no claims: the production validator has
rejections the oracle cannot raise (`INSTANCE_ID_NOT_PATH_DERIVED` under `requirePathInstanceIds: true`, which Precise sets,
`solvePrecise.ts:631`; `CLAIMED_SPEND_MISMATCH` / `CLAIMED_ACQUISITION_MISMATCH`, `validate.ts:35-37`, `:93-95`), and none of them can fire on
a decoded build.

---

## 8. The main theorem

**Theorem S.** *Let `w` be in the declared domain, `r` accepted, and A-DATA, A-VAL, A-ARITH, A-PARSE, A1-A4 hold. Then
`solvePrecise(r)` (`solvePrecise.ts:586-1148`) satisfies:*

1. *Every published build is in `F_phys` and its published score is its exact score.* (`decodeFast` + exact validation, `:763-805`; only
   validated candidates enter the search, `search.ts:348-351`.)
2. *If the result is a certified build, `score(B*) >= OPT - tau`* (section 4.2 with Theorem B; the bounds used are settled, decision 5a).
3. *If the result is `empty`, `F_phys = empty`* (Theorem I).
4. *Every published lower bound is `<= score(B*) <= OPT`; every published finite upper bound is `>= OPT`*, under A1 and A3: every node bound it
   joins comes from a settled verdict (two agreeing qualified solves) or is inherited from one, and any node without one makes the published
   upper bound unknown (`null`), never finite (G1, closed). Since 2026-10-18 a node bound may also be the a-priori cap bound of Proposition A
   (section 16), which needs no native assumption.
5. *For a request without TED, and on a TED node with `hi <= 3` and a double gear factor, the model solved is the target model up to the
   padding, and the target model is an exact reformulation of the physical domain* (Theorem E). This is narrower than `model.exact`
   (`specializeFast.ts:1331`), which is also true on singleton `constant_exact` nodes, whose penalty line sits up to one ulp below `q`, and on
   nodes with a non-double gear factor, whose `gear_def_lo` / `gear_def_hi` rows are inequalities (review GAP 6). On those nodes the model is
   a relaxation in the relaxing direction (Lemma T and Theorem L), which is all soundness needs; `model.exact` there only means "a `solved`
   verdict closes the node", and it makes overswinging optima rejections (G3).

All five statements are subject to the owner-accepted native deviations of decisions 4 and 5b (section 5): "`>= OPT`" means
"`>= OPT - eps_native`" with `eps_native` unquantified, assumed zero and observed below `1e-11` except one `1.1e-5` integrality case that the
sanity guard caught.

---

## 9. Assumptions, code dependencies and scope

### 9.1 Non-native assumptions

| Id | Assumption | Where used | Corroboration |
| --- | --- | --- | --- |
| A0 | Declared domain (P1-P4) and accepted request | everywhere | the blueprint guard; 172/172 pinned guns prepare |
| A-DATA | The oracle's domain, transported through the bridge, is the domain of section 1.2 over the production `ItemLookup` and `SolveParams` (trader canonicalization, per-item flea gate, exact barter prices from the data layer, trader-only receivers, dropped non-mod allowlist entries, removed camora slots, category chains, receiver magazine capacity 0, defaults of weights and levels) | Lemma 2, every rule mapping | `reference/bridge/*.test.ts`, harness |
| A-VAL | For every build with path-derived instance ids and no claimed spend or provenance (every build `decodeFast` produces), `preparePhysicalValidator(...).validate` accepts it iff the oracle's `inspectBuild` does. Soundness (accepts only oracle-valid builds) is what every witness depends on; **completeness** (rejects no oracle-valid build) is what every certificate depends on through the cuts of Lemma C. Production-only rejections (`INSTANCE_ID_NOT_PATH_DERIVED`, `CLAIMED_SPEND_MISMATCH`, `CLAIMED_ACQUISITION_MISMATCH`) are outside this scope and cannot fire on a decoded build | Theorem S.1, Lemma C | validator agreement tests (`f6acab1`); exact-rational reimplementation (`src/solver/physical/validate.ts:1-45`); review `lift.mts`: 33,542 oracle-accepted builds decoded and accepted |
| A-ARITH | IEEE binary64 JavaScript numbers; BigInt rationals are exact; `ratRoundDown`/`ratRoundUp` return the largest double `<=` / smallest `>=` (their loops check the postcondition exactly, `src/solver/physical/rational.ts:37-66`); `ratFromDouble` decodes exactly | proof layer, Lemmas N, A, M, O, T | unit tests of `exact.ts`, `rational.ts` |
| A-PARSE | `parseLpText` + `compareReadback` decide model equality; the readback is the model HiGHS solved | Theorem B, I | `NATIVE_FRAME.assumptions[1]`; `docs/stage3/native-evidence.md` section 1 |

### 9.2 Native assumptions (exactly the stated ones)

| Id | Assumption | Source |
| --- | --- | --- |
| A1 | A qualified solve's MIP dual bound (also at a limit stop) is at least the maximum of the parsed model. Known deviations accepted by the owner: floating-point noise (decision 4) and the two-sided integrality shift (decision 5b) | `nativeProof.ts:44`, `:47`; `docs/stage2-plan.md` decisions 4, 5b |
| A2 | Row feasibility tolerances do not enter an upper bound; primal points are re-validated exactly | `nativeProof.ts:46` |
| A3 | Two agreeing qualified solves (different seeds, presolve off, declared tolerances) are not wrong the same way. Broken once by HiGHS at its default `small_matrix_value`, which no solve uses since (section 20) | `nativeProof.ts:48`; decision 5a |
| A4 | A relaxed-edge text settled Infeasible by two agreeing qualified solves has no feasible point; this is sound but not complete, and a relaxation sharing a false Infeasible is not detected | `nativeProof.ts:49`; decision 5a (2026-10-12) |

No claim is taken from a presolved solve (`nativeProof.ts:148-150`, `nativeSolve.ts:168-211`, decision 5), and statuses that report no verdict
are inconclusive, never infeasibility (`nativeSolve.ts:53-69`).

### 9.3 Code behaviour the proof relies on (Revision 1 working tree, base `dae163a`)

| Behaviour | Location |
| --- | --- |
| Unrolling expands every retained candidate and throws on a repeat (P2) | `blueprint.ts:416-456`, `:439-442` |
| One owner template per raw slot id (P1) | `blueprint.ts:381-397` |
| Template-level masks, viability, contradictions, activity | `domain.ts:198-231`, `:238-255`, `:258-268`, `:270-289` |
| Union candidate sets, Kahn order, copy bounds | `templateGraph.ts:74-115`, `:117-128`, `:147-179` |
| Lemma 1 asserted on every domain, failure is a solver error | `specializeCount.ts:66-120`, `solvePrecise.ts:621-626` |
| Certified mode: no single-copy restriction, proof layer | `specializeFast.ts:379-382`, `specializeCount.ts:133` |
| Columns and bounds | `specializeFast.ts:595-632`, `:676-682`, `:808-834` |
| Supply, cover, wallet | `specializeFast.ts:641-690`, `:898-902` |
| Structure rows | `specializeFast.ts:694-717` |
| Conflict rows, clique cover | `specializeFast.ts:417-461`, `:720-746` |
| Includes | `specializeFast.ts:748-762` |
| Statistics, clamps, gear, TED, node rows | `specializeFast.ts:780-904` |
| Caps (recoil padded) | `specializeFast.ts:906-940` |
| MOA rows and dominance | `specializeFast.ts:960-983`, `proof.ts:129-176` |
| Objective plan, frame error, read-through | `specializeFast.ts:1023-1131`, `proof.ts:275-392` |
| Read-through exactness asserted (GAP 8a) | `specializeFast.ts:134-149`, `:1045`, `:1057` |
| Constant rows dropped or contradictions | `specializeFast.ts:531-562` |
| Relaxed text | `specializeFast.ts:1322`, `lpText.ts:150-153` |
| Active-range enclosures | `bounds.ts:33-83`, `numeric.ts:60-64` |
| Padded right-hand sides | `proof.ts:92-103` |
| Penalty lines | `spatial.ts:81-131` |
| Decoder | `decodeFast.ts:35-124` |
| Cuts | `fastCut.ts:44-102`, `solvePrecise.ts:1088-1097` |
| Qualification and bound evidence | `nativeProof.ts:85-170` |
| Native options (presolve off, tolerances 1e-9 / 1e-7) | `nativeSolve.ts:100-117`, `solvePrecise.ts:665` |
| Opinions, second opinion, settlement | `solvePrecise.ts:490-581`, `:821-926` |
| A found point blocks impossible (G2) | `solvePrecise.ts:487`, `:533-535` |
| Only checked bounds (G1): no evidence on any non-settled verdict | `solvePrecise.ts:540-541`, `:891-898`, `:929-941`, `:961`, `:984-988`, `:1019-1021` |
| Split-only shortcut (F1) | `solvePrecise.ts:468-473`, `:786-790`, `:768`, `:826`, `:881`; `search.ts:108-114`, `:341-352` (Revision 1 lines; see section 13) |
| Split-only shortcut with a witness (F1', 2026-10-13) | `solvePrecise.ts:562-581`, `:992-1003`, `:978`, `:1045`, `:1100`, `:1021`; `search.ts:348-363` |
| Witness native stop (F2) | `solvePrecise.ts:786`, `:855-860`, `:891-898`; `moaFloor.ts:254-264` |
| Relaxation must agree | `solvePrecise.ts:953-1003`, `:1102-1108` |
| Relaxed-first strategy | `solvePrecise.ts:419`, `:1025-1077` |
| Bound sanity guard (not relied on) | `solvePrecise.ts:387-392`, `:792-802` |
| Search: node bounds, join, fathoming, certified, empty | `search.ts:146-166`, `:278-406` |
| Root intervals | `solvePrecise.ts:449-455`, `:1112-1116` |

### 9.4 Scope

- **In scope:** `solvePrecise` on the declared domain for every accepted request (weighted and Tchebycheff, every cap, includes, excludes,
  presets, stash, barters with whole lots, TrueErgo and Prevent Overswing, MOA caps), and therefore every operation insofar as it consumes a
  `solvePrecise` result (Optimize, Gunsmith optimization, ideal-point endpoint solves, MOA floor trials: `src/solver/solver.ts:434`,
  `src/solver/moaFloor.ts:315`).
- **Out of scope:** cyclic part data (an internal error); `SLOT_ID_COLLISION`, `MIXED_AMMO_SLOT`, `BAD_PRESET`, `OCCURRENCE_LIMIT` and other typed
  input errors; Fast (`solveFast`), beyond its witness contract (every published Fast witness passes the same validator); the correctness of
  HiGHS; the composition logic of the operations themselves (floor bisection, Explore classification, payoff-table derivation), whose
  correctness is ADR 0004 / ADR 0013 section 6 material and rests on the certificates proved here; the admissibility of the payoff table
  (an input, INTERPRETATIONS.md choice 17); game authority of the provisional MOA model.

---

## 10. GAP register

| Id | Severity | Statement | To close |
| --- | --- | --- | --- |
| G1 | **Closed (Revision 1)** | Was: the upper bound of an unresolved or failed node could come from a single qualified solve (five sources, section 5) and was published for `feasible` / `incomplete` results. Now only settled verdicts carry a bound (enforced once in `evaluate`); a node without one makes the published upper bound and gap `null` | Done: owner decision "Only checked bounds" (2026-10-12); amended 2026-10-18 to admit the solve-free cap bound (section 16) |
| G2 | **Closed (Revision 1)** | Was: two qualified Infeasible opinions settled a node against a third qualified opinion with a primal point, on relaxed and integer texts. Now any found point or verified build blocks the Infeasible settlement | Done: owner decision "A found point blocks impossible" (2026-10-12) |
| G3 | Affects completeness only | Certified infeasibility (and optimality) is not complete: padding and tolerance boundary points, cuts that break total unimodularity of the relaxed text, 16 rejections per node (including overswing rejections on `model.exact` nodes with a non-double gear factor, review GAP 7), six seeds | Accepted as is; an exact boundary proof would close it |
| G4 | Assumption (affects the scope of every certificate if wrong) | A-DATA: the bridge transport of the oracle's domain to the production data model is corroborated, not proved | A written mapping proof of `reference/bridge/toFixture.ts`, or accept as tested |
| G5 | Assumption (affects witnesses and, through Lemma C, certificates if wrong) | A-VAL: production validator equals oracle validator in both directions; corroborated by the agreement tests | A side-by-side rule proof of `validate.ts` against `reference/oracle/validate.ts`, or accept as tested |
| G6 | Documentation, clamp units reconciled 2026-10-18 | ADR 0009 principle 1 describes an explicit `u_i` surrogate; the count model substitutes it into lot cover with dominance, lot-bound and linear reductions (Lemma A). ADR 0007's 2026-10-18 amendment reconciles its historical scaled clamp formulas with current cap 100 and Lemma H. ADR 0003 states pairwise or per-instance conflict rows; the count model uses a clique cover of presence rows (Theorems L and P) | Remaining acquisition and conflict documentation needs an amendment note citing this proof |
| G7 | Documentation (robustness) | `copyBounds` relies on Kahn's order covering every active template, without an assertion; true on the declared domain (Lemma 3) | `assert(topological.length === activeTemplateCount)` |
| G8 | Documentation | The bound sanity guard scales with the request tolerance and detects only shortfalls a same-node build exposes; the proof does not rely on it | None needed; keep the comment honest |
| G9 | **Closed (Revision 1)** | Review GAP 8a: the power-of-two read-through was assumed exact; an underflow could exclude a build's value from a scaled column's domain | Done: asserted (`readThroughRange`, `exactPowerOfTwoProduct`), internal error otherwise |
| G10 | Assumption (documentation) | Review GAP 8b: an edge-free integer text's settled Infeasible has no independent relaxation check; it rests on A3 alone | Stated in Theorem I case 3; edge-free models are trivial |

No code defect that makes a published certificate wrong under the stated assumptions was found. G1 and G2, the two places where the code gave
a weaker guarantee than its surrounding comments suggested, are closed in Revision 1; neither was a counterexample to a certificate under
A1-A4.

---

## 11. Corroborating evidence (not proof steps)

- **Gates A/B/C on production Precise** (`reference/harness/countGates.differential.ts`, `countGates.differential.test.ts`): 144 gated
  ledger cases pass (7 owner-approved precision cells from decision 5b, 2 known native-defect cells), the 5 cyclic cases refused; the seeded
  campaign gated 2,171 of 3,200 worlds (868 cyclic refused, 161 oracle-incomplete skipped) with no model failure, 4 native-defect cells and
  2 precision cells (`frontend/s3gates-status.md`). Native defects found there led to the 2026-10-12 decisions (retry seeds; relaxation must
  agree), cited in sections 5 and 6 (`reference/harness/countGates.nativeDefects.differential.test.ts`).
- **Native, parser and numerical evidence** (`docs/stage3/native-evidence.md`): readback equality on the production count model including the
  relaxed text (section 1), full-precision primals and dual bounds (2), filtering detection (3), finite auxiliary domains (4), completed and
  limit-stopped runs (5), the bound-error statement and defect fixture (6), second-opinion paths (7), pinned loader (8), inconclusive solves
  and relaxation agreement (9).
- **Research campaign for the plain Fast count model** (`docs/research/acyclic-fast-exactness.md` section 7): 5,361 gated cases; the MOA
  deviation it found is the one Lemma M closes with the dominance rows.
- **Lemma 1 on real data:** 60,689 (template, slot) pairs of the pinned snapshot agree (`tests/research/acyclicFast.pinned.test.ts`); the
  production assertion runs on every domain.
- **Phase 2.10 measurement:** 172 pinned guns certified in both profiles with the same optimum as the occurrence model wherever both certified
  (`docs/stage2-plan.md`, decision 2d, Phase 2.10 result).

---

## 12. Revision 1 (2026-10-12)

Revision 1 answers the adversarial review (`docs/proofs/count-model.review.md`, findings numbered as there) and records the owner decisions
of 2026-10-12 (F1, G1, G2, GAP 8a). Code changes are in `src/solver/physical/solvePrecise.ts`, `search.ts`, `specializeFast.ts`,
`errors.ts` and `src/solver/moaFloor.ts`; no oracle, ledger or baseline file changed. Every `file:line` of this document was re-cited at the
Revision 1 working tree (the cited lines moved by the code changes; oracle and unchanged files keep their lines).

| Review finding | Verdict there | Change in Revision 1 |
| --- | --- | --- |
| 1. Lemma TU | OK (wording) | "identity rows" now reads "column bounds"; a sentence says TU is used only for completeness and tightness (section 7). |
| 2. Theorem R | OK (R.4 to point to G1) | R.4 says the relaxed bound no longer travels as node evidence on the veto path (`relaxedUncut` is a flag; G1). |
| 3. Lemma C / A-VAL | GAP (documentation) | A-VAL restated for builds with path-derived instance ids and no claimed spend or provenance; the completeness half is named as the one certificates depend on through cuts; the production-only rejections are listed and shown not to fire on decoded builds (section 7 note, section 9.1). |
| 4. G1, scope wider | GAP (bounds of uncertified results) | **Closed by code** (owner decision "Only checked bounds"): all five single-solve sources (limit-stopped first opinion; timed-out, limit-stopped or unqualified second opinion and unresolved disagreements; relaxed try carried through the fallback and `relaxationAgrees`' unresolved return; `failed` evaluations with the rejected solve's dual bound; the `stopAtFirstWitness` short-circuit) carry no evidence, and `evaluate` enforces it once for every non-`solved` verdict. A node without a settled verdict keeps its inherited bound; a live unknown bound makes the published upper bound and gap `null`, explicitly. Section 5 (G1), Theorem S.4, section 10. |
| 5. G2, also on integer texts | GAP (certificate hardening) | **Closed by code** (owner decision "A found point blocks impossible"): `foundPoint` (an Optimal, or a qualified solve with a primal point) or a verified build blocks the Infeasible settlement in `settleOpinions`, on every text it judges (relaxed-first, integer, `relaxationAgrees`). Section 6 (G2), section 10. Test: `[infeasible, optimal-with-point, infeasible]` is unresolved. |
| 6. Lemma 1, Cor. 1, Lemma 3, Lemma D, Theorem P | OK | none. |
| 7. Lemma A | CITATION + GAP | Barter lot prices are `>= 0` (accepted at `acquisition.ts:102`), with the free-lot rounding remark (a total in `(0, 1/2)` rounds half-up to `0`, identically in production and oracle); `priceUpper` is justified through `priceTerms`, which counts every product term, so the `sumEnclosure` widening covers the extra product rounding (Lemma A items 2 and 4). |
| 8. Lemma M | OK | none. |
| 9a. S.5 vs Theorem E | GAP (documentation) | Theorem S.5 now reads "a TED node with `hi <= 3` and a double gear factor", and says what `model.exact` additionally covers (singleton `constant_exact` nodes up to one ulp below `q`, non-double gear factors) and why that is still sound (relaxing direction). |
| 9b. Overswing rejections on exact nodes | GAP (completeness only) | Added to G3: such points are cut, not refined, and can exhaust the 16 rejections. |
| 9c. Read-through "exact division" | GAP (documentation; certificates only on pathological data) | **Closed by code** (GAP 8a): `readThroughRange` asserts the round trip `scaled * 2^k === range` and `exactPowerOfTwoProduct` the coefficient product; failure is the internal error `INEXACT_READ_THROUGH` (Theorem L; register G9). Test: `tests/physical/readThrough.test.ts`. |
| 10. Theorem I case 3 (edge-free) | GAP (documentation) | Case 3 now says the verdict rests on A3 alone, not on an independent A4 check (GAP 8b; register G10). |
| 11. Citations | 1 CITATION, 2 nits | The barter citation is fixed (item 7); section 1.4 mentions the padded vertical recoil right-hand side; the `Opinion.point` citation now lists where it is computed and returned, and that it is read (G2). |

New in Revision 1, not from the review:

- **Proposition F1 (owner decision F1, "skip the second solve for splits").** A first opinion that leads only to a split (a qualified Optimal of
  an inexact node with no verified build, no rejected point and a split point, whose bound would not fathom the node against the incumbent) is
  returned as a `split` evaluation without a second opinion. Section 4.2 proves that a split discards nothing (the closed halves cover the
  node), that the evaluation contributes no bound, prunes nothing and certifies nothing (the search never reads its evidence; the children
  inherit the node's own bound), and that every certificate still rests on settled verdicts; a first opinion whose bound would fathom keeps
  the full decision-5a rule. Measured effect: Stage 3 floor finding F1 resolved (`docs/stage3/floor-measurement.md`).
- **Witness native stop (owner decision F2).** A floor witness's `nativeStop` is the HiGHS status of the solve that produced it
  (`VerifiedBuild.nativeStatus`), and the first-witness short-circuit's reason is that solve's real stop. Not a proof step (a trace
  diagnostic); listed in section 9.3.
- **Theorem S.4** no longer carries the G1 caveat: every published finite upper bound rests on settled verdicts (A1 and A3).

---

## 13. Amendment of 2026-10-13: the split-only shortcut with a witness

Owner decision (2026-10-13, amending F1). The F1 shortcut required "no verified build"; nearly every TrueErgo node finds one (the relaxed-edge
optimum is integral), so F1 fired on 0 of 730 TrueErgo nodes while second opinions were about half of TrueErgo time
(`docs/stage3/ted-seed.md`). Proposition F1' (section 4.2) admits a first opinion with a verified build when its bound is more than `tau` above
the incumbent, its own build and any other build the evaluation brings, and the interval can be split at its split point; the build is kept
as a witness, the bound is not used. Floor queries keep the 2026-10-12 rule. The 2026-10-12 rule stays selectable (`splitShortcut: 'f1'`) as
the measured baseline. Theorem S is unaffected; no oracle, ledger or baseline file changed. Code: `src/solver/physical/solvePrecise.ts`
(`leadsOnlyToSplit`, `splitOnly`, `PRECISE_SPLIT_SHORTCUT`, telemetry `splitWitnessNodes`), comments in `search.ts`. Tests:
`tests/physical/solvePrecise.splitWitness.test.ts`. Measurement: `docs/stage3/split-shortcut.md` (172 pinned guns, identical certificates,
scores and published bounds). Line citations of sections 4.2 and 9.3 that name F1' are at this amendment's working tree; the Revision 1
citations of Proposition F1 are left as written.


## 14. Amendment of 2026-10-13: concurrent payoff endpoints

Sweet Spot computes its payoff table from three endpoint solves with weights `(100, 0, 0)`, `(0, 100, 0)` and `(0, 0, 100)` (since 2026-12-27 those of section 21)
(`src/solver/solver.ts`, `computePayoff`). Measurement: `docs/stage3/sweet-spot.md`.

**Concurrent endpoints.** The three endpoints now run at the same time (`computePayoff`, `PayoffOptions.concurrent`). This changes no solve:
each endpoint is an independent `solvePrecise` call, each native solve depends only on its text and options (`docs/stage3/parallel-pool.md`,
determinism argument), and the outcomes are read in weight order, so the error reported is the one of the first failing endpoint, as before.
Nothing in this document depends on the order of the endpoint solves. Theorem S, the node cover and Propositions F1 / F1' are unaffected.


## 15. Amendment of 2026-10-14: the owned receiver when no base can be bought

Owner decision (2026-10-14, `docs/adr/amendments/2026-10-14-owned-base-fallback.md`; reference interpretation 18). If the receiver has no
legal offer and no preset of it has one, the naked receiver is owned: it is the only base and costs 0. Otherwise nothing changes.

**What changes in the definitions.** R-base (section 1.2) and `Bases` (section 1.3) gain the same clause: when the purchasable base set
`P` is empty, the accessible base set is `{ o }`, the naked receiver with `price_o = 0` and `q_{o,t} = 0` for every `t`. When `P` is not
empty, the accessible base set is `P` as before. The oracle (`reference/oracle/acquisition.ts`, `receiverOwned`, `accessibleBases`,
`basePriceOf`, `acquire`) and production (`domain.ts`, the base `{ kind: 'naked', owned: true }`; `validate.ts`, `baseSource`) implement the
clause separately, and the blueprint differential compares them (`reference/harness/blueprint.differential.test.ts`, tests 4 and 5).

**Why every lemma still holds.** The fallback base is one more base option with zero price; nothing in the proof reads a base price except
the wallet, and nothing reads the reason a base is accessible.

- Lemma 1 and Corollary 1 are about templates, slots and masks; they never read a base. Unchanged.
- Lemma 2 (the masks lose no physical build): a physical build has a base in the oracle's accessible set, which is now the same set the
  domain lists (both sides decide `P` from the same legal offers, interpretation 10, and add `o` exactly when `P` is empty). The template
  masks read `presetSupply` only over preset bases, and `o` supplies nothing, so `supply(t)` and every mask are as before. Unchanged.
- Lemma 3 (copy bounds): independent of bases. Unchanged.
- Theorem L (lifting): set `base_o = 1`. The base row `sum_b base_b = 1` holds. Supply caps and lot covers see `q_{o,t} = 0`, the same terms
  as the naked receiver had before. The wallet gets `-price_o base_o = 0`, which the writer drops (`lpText.ts`, `mergeTerms`), and the oracle's
  spend adds 0 for the base (`acquire`, `base.price = 0`). So the lifted point has the oracle's spend and score. The price enclosure of 3.2
  starts at `max(0, price_b) = 0` and still counts `bases.length >= 1` terms, so its argument is unchanged.
- Theorem P (projection): the decoder returns `{ kind: 'naked' }` for `o` (`decodeFast.ts`), and the validator accepts it with
  `basePrice = 0`, `baseSource = 'owned'` exactly when `P` is empty, as the oracle does (`validatorLedgerBuilds.differential.test.ts`).
- Section 4 (objective, numerics, TED search): no coefficient is added; a coefficient of 0 is not emitted, so the matrix-filtering check and the
  frame error are unchanged (all 170 nonempty pinned default domains carry a proof with nothing withheld, `countModel.pinned.test.ts`).
- Theorem I, case (a): the domain can no longer be empty for want of a base; an empty domain now means a root required slot nobody can fill,
  and the argument for that case is unchanged.

**Effect.** On the pinned snapshot with the benchmark request, the 19 guns that were certified infeasible all had no accessible base; 17 now
have builds on the owned receiver and 2 (KS-23M, AK-50) stay infeasible because a root required slot cannot be filled. Ledger family 5 records
the rule (three changed expectations, six new cases; `reference/ledger/family05_bases.ts`).


## 16. Amendment of 2026-10-18: the a-priori cap bound (G1 amended)

Owner decision (2026-10-18), amending G1 ("Only checked bounds", section 5). G1 admits one bound source besides settled verdicts: an upper bound
computed without any solve, in exact rationals, from the objective's structure. A node whose a-priori bound is within `tau` of the incumbent, or
below it, is fathomed with no native solve and no second opinion. Every other part of G1 stands: no single-solve bound enters any node.
Measurement: `docs/stage3/heavy-leaf.md`. Line citations in this section are at this amendment's working tree.

**Proposition A (the cap bound).** *Let the request's objective be the weighted sum (no ideal point) under TrueErgo, with resolved weights `e`
finite and `>= 0`, `r = 0` and `p = 0`. For every real `lo` and every `B in F_phys` with `W(B) >= lo`, `score(B) <= A(lo) := e (100 - q(lo))`, with
`q(W) = max(0, 100 - 300 / W)` as the oracle defines it.*

*Proof.* The oracle's weighted score is `(e / 10) fE - r fR - (p / 1000) fP` (`reference/oracle/score.ts:63-67`), and under `use_true_ergo`
`fE = 10 TED` (`:26-33`). With `r = p = 0` the last two terms are 0 whatever `fR` and `fP` are, so `score(B) = e TED(B)`. `TED = eff - q(W)`
(`reference/oracle/stats.ts:33-35`) with `eff` the second clamp of the gear-scaled first clamp, so `eff <= 100` (`:17-25`, `ERGO_CLAMP_MAX`).
`q` is nondecreasing on the reals: 0 up to 3 kg, `100 - 300 / W` increasing above, and continuous at 3 kg. So `W(B) >= lo` gives
`q(W(B)) >= q(lo)` and `TED(B) <= 100 - q(lo)`, and `e >= 0` gives the claim. QED

Production evaluates `A(lo)` as `aprioriScoreBound` (`src/solver/physical/proof.ts:441-445`). It returns `null` unless TrueErgo is on, there is no
ideal point, `r` and `p` are 0 and `e` is finite and `>= 0`. Otherwise it returns `exactObjectiveScore(weights, null, { fE: 10 (100 - q(lo)), fR: 0,
fP: 0 })`. That is the function that scores every verified build (`solvePrecise.ts:789`, `solveFast.ts:291`), called with the same weights and
ideal point (the node model's `objective`, captured from the first model built: `solvePrecise.ts:718`, `solveFast.ts:216`) and the same
`useTrueErgo` flag. `q(lo)` is `exactWeightPenalty` of the binary64 `lo` (`spatial.ts:30-32`), the same formula as the validator's
`weightPenaltyOf` (`validate.ts:294`) and the oracle's `weightPenalty`. Every quantity is a BigInt rational of two binary64 leaves (`e`, `lo`)
and three integer constants. No LP text, no native solve and no floating-point operation is involved (A-ARITH). By Theorem S.1 the exact score
of a production build is its oracle score, so `A(lo)` bounds production's scores too.

**How it enters the search** (`search.ts:293-297`, `:311-319`). A node created on an interval takes `min(inherited, A(lo))` (`tighterBound`,
`:154`, the helper `nodeBound` also uses).

1. The node cover is unchanged: the bound moves no interval and no split point.
2. Every node bound is still at least the best exact score in its node: the inherited bound by Theorem B and the settled-origin argument, `A(lo)`
   by Proposition A, and the smaller of two upper bounds is an upper bound.
3. A node within `tau` of the incumbent is fathomed before any limit check and before `lookahead` sees the live list (`:339-351`). Its bound
   joins `fathomed` and so stays in the composed upper bound `join(incumbent, fathomed, live)`. Hence `UB >= OPT` as in section 4.2.
4. Fathoming needs an incumbent (`withinTolerance`), so `empty` (completed, no incumbent, nothing fathomed) is unchanged. Emptiness still comes
   only from proofs of emptiness (Theorem I).
5. `certified` still needs `completed` and an exact gap within `tau`. A node fathomed a priori has a bound at most `score(I) + tau`, so it
   adds at most that to the gap.

**Theorem S under the amendment.** S.1, S.3 and S.5 do not read node bounds and are unchanged. In S.2 and S.4, every node bound joined into a
certificate or a published finite upper bound comes from a settled verdict (two agreeing qualified solves), is inherited from one, or is the
cap bound `A(lo)` of Proposition A, which rests on no native assumption.

**Why no second opinion.** Decision 5a's second solve exists because a native answer can be wrong (A1 and A3 can fail,
`tests/physical/solverDefects/`). `A(lo)` has no native answer to doubt. It is a closed-form rational of the request's weight and the node's lower
end, evaluated in exact arithmetic, and its validity is the oracle's own TED definition (Proposition A). A second seed has nothing to disagree
about.

**Scope.** Active on every TrueErgo request scored `e x TED`. At this amendment that was the ergonomics payoff endpoint `(100, 0, 0)` of a TrueErgo Sweet
Spot table, and an Optimize with recoil and price weights 0. Since 2026-12-27 both carry small tie-break weights (section 21 for the endpoint), so the bound is
off there and only a caller that sends exact zeros gets it. Inactive under Tchebycheff (the Sweet Spot final solve), any
`r > 0` or `p > 0` (the default Optimize weights are 1, 1, 0.1), and with TrueErgo off (Prevent Overswing alone scores capped ergonomics, which has
no weight term). Prevent Overswing with TrueErgo only adds `ted >= 0` (`specializeFast.ts:993`, the validator's `OVERSWING_PREVENTED`). It
shrinks `F_phys` and leaves the score alone, so Proposition A holds there unchanged. Fast passes the same bound to the same search
(`solveFast.ts:413`). A Fast result is never a certificate, and its `approximate_optimal` keeps its meaning by points 1 to 5, with Fast's model
bounds in place of Theorem B. The roots of a search are created before any model exists, so they carry no a-priori bound, and every child does.
A root would gain nothing: it is the first node evaluated, or it starts at or below 3 kg, where `A = 100 e`.

**Lookahead.** The prefetch of upcoming nodes (`solvePrecise.ts`, `lookahead`; `speculativeSolves.ts`) only sees nodes still live after point
3, so a node whose a-priori bound is within `tau` of the current incumbent is never prefetched. A node prefetched while it was still promising
and fathomed after a later incumbent is abandoned, as any node fathomed by a later incumbent was before. No result depends on the lookahead
(the `SearchOptions.lookahead` contract).

Tests: `tests/physical/aprioriBound.test.ts` checks Proposition A against the oracle on every accepted build of the 150 in-scope ledger fixtures
made heavy, with three ergonomics weights, with and without Prevent Overswing. On the same fixtures Precise returns the oracle optimum with a
published upper bound at least the optimum, and the bound is off with a recoil weight. `tests/physical/search.test.ts` checks that an interval
proved hopeless is never evaluated while the answer and certificate are kept, and that a stopped search publishes the a-priori bound of an
unevaluated node. No oracle, ledger or baseline file changed.

## 17. Amendment of 2026-12-27: grouped slots before the relaxed edges

Production Precise now solves a third text of a node before the two of section 7: the *grouped* text (`CountModel.groupedSlotRelaxation`,
`src/solver/physical/groupedSlots.ts`). It may settle or split the node on an optimum and nothing else. MOA floor queries
never use it. Payoff-table endpoints did not either until section 21. This section names symbols, not lines. Measurement and reasons:
`docs/stage3/precise-grouped-slots.md`.

**The text.** Call a graph slot *blocked* when an active template conflicts with it. Two unblocked graph slots are in the same slot group `S` when they
have the same candidates and the same required flag; a blocked slot is a group of its own. Two active templates are in the same child group `K`
when the same slot groups hold them. The grouped text is the relaxed-edge text with the columns `e_rho_t` replaced by one continuous column
`f_K_S` (written `gf_K_S`) for every child group `K` that `S` holds, `0 <= f_K_S <= min(sum over t in K of U_t, sum over rho in S of U_owner(rho))`, and
the three families that read an edge replaced as follows:

- parentage, one row per `K`: `sum_{t in K} n_t - sum_S f_K_S = 0`;
- capacity, one row per `S`: `sum_K f_K_S - sum_{rho in S} n_owner(rho) (<= | =) 0`, a root slot counting 1 on the right-hand side;
- slot conflict: `sum_K f_K_{rho} + V_rho pres_t <= V_rho`, with the same `V_rho`.

Every other column, bound and row is the same line of text, the padded rows and the objective included, so the proof record of the model describes the
grouped text too (`tests/physical/solvePrecise.groupedSlots.test.ts` compares the lines on seeded worlds). `assessNativeResult` compares the
readback with the text that was solved, whichever it is.

**Lemma G (the grouped text is the projection of the relaxed-edge text).** *Let `x` be values of all columns except the edges, with every `n_t` real
and `>= 0`. There are edges `e` with `(x, e)` in the uncut relaxed-edge text iff there are flows `f` with `(x, f)` in the grouped text. In
particular both texts have the same optimal value.*

*Proof.* The rows and bounds that read neither are common, so only the assignment rows matter.

*From edges to flows.* Put `f_K_S = sum_{t in K, rho in S} e_rho_t`. Summing `in_t` over `K` gives the parentage row, because every slot that holds
`t` lies in one group. Summing the capacity rows (or, for an optional root slot with one candidate, its column bound) over `S` gives the capacity
row, because every candidate of a slot of `S` lies in a child group that `S` holds. A blocked slot is its own group, so its conflict row is the same
sum. The column bounds of the edges and the capacity of each slot give the bound of `f_K_S`.

*From flows to edges.* Let `N_K = sum_{t in K} n_t` and `F_S = sum_K f_K_S`. The capacity row lets us pick occupancies `a_rho >= 0`, `rho in S`, with sum `F_S`
and `a_rho <= n_owner(rho)` (1 for a root), with equality when the slots are required. Put `e_rho_t = f_K_S (n_t / N_K) (a_rho / F_S)`, and 0 where `N_K` or
`F_S` is 0. The edge exists: some slot of `S` holds `t`, and all slots of `S` have the same candidates. Summing over the slots of `t` gives
`(n_t / N_K) sum_S f_K_S = n_t`. Summing over the candidates of `rho` gives `(a_rho / F_S) sum_K f_K_S = a_rho`, so the capacity and conflict rows hold.
`e_rho_t <= min(a_rho, n_t) <= min(U_owner(rho), U_t)` gives the column bound. QED

**Theorem G (the grouped stage keeps every certificate sound).**

1. *Its bound is a bound of the node.* Every physical build of the node lifts into the integer text (Theorem L), so into the relaxed-edge text, so by the
   first half of Lemma G into the grouped text with the same objective. Theorem B then applies to the grouped text word for word: same padded rows, same
   objective frame, same qualification, same second opinion on the same text.
2. *Its witness is a physical build.* An integral flow is expanded to edges (`GroupedSlots.expand`), and the result is decoded, validated and scored exactly
   like any other point. The proof does not rest on the expansion: one that fails leaves the node to the texts of section 7. A point the validator
   rejects is not cut out of anything; the node goes on without it.
3. *It proves no emptiness.* An Infeasible verdict of the grouped text is discarded. Theorem I still rests on the relaxed-edge and integer texts alone.
   By Lemma G nothing would be lost on paper by accepting it. In floating point something is: ledger case
   `F04-near-cap-min-ergonomics-gap-2e-20` has a build within 2e-20 of its cap, and HiGHS 1.15.1 called its grouped text Infeasible under two
   seeds.
4. *It is accepted only when it moves the search on.* A `split` carries no bound (Proposition F1'). A settled optimum is returned when its bound closes the
   node (within `tau` of the incumbent or of the node's build) or the node can still be split (`usefulBound`). Otherwise the later texts may still prove a
   tighter bound, so they are solved. A disagreement, a withheld proof or an inconclusive solve is a fallback too.
5. *What it found counts against the later texts.* Its verified build, and a qualified point of its first opinion, veto a later Infeasible (G2; by Lemma G the
   point is one of the relaxed-edge text). A verified build whose exact score is above the settled bound of a later text, by more than the
   shortfall limit of section 5, refutes that bound: the node is `unresolved`, and no bound is published. This only withholds certificates.

So S.1 to S.5 hold as stated, with "a text of the node" ranging over three texts instead of two. No native assumption is added. A1 and A3 are now also
read for the grouped texts, which are different inputs to the same solver; the evidence that HiGHS does not fail more often on them is in the stage 3 note,
and it is evidence, not proof.

**Completeness.** The stage loses no certificate the later texts would have reached, time apart: every case in which it does not return falls through to
them. Time can be lost: a node whose grouped text does not settle has spent those solves.

**Order of solves.** The grouped text is the first text of a node, so it is the one prefetched on a pool (`firstText`). That changes when a solve
starts, not what it returns.

## 18. Amendment of 2026-12-27: the default tolerance follows the weights

Owner decision (2026-12-27). `tau` was `resolveTolerance(r.objectiveTolerance)`, by default `1e-5` for every request. It is now `resolvePreciseTolerance(r)`:

- the requested `objectiveTolerance` when it is finite and not negative, as before;
- `1e-5` for a Tchebycheff request without one;
- `max(1e-5, 2e-7 max(e, r, p))` for a weighted request without one, over the resolved weights (section 1).

It equals the old default while every weight is at most 50. Payoff-table endpoints are weighted requests at weight 100, so theirs is `2e-5`.

**What the proof needs of `tau`.** It is one non-negative finite double, fixed for the whole request before any solve. No lemma or theorem above uses its
value or how it was chosen. The places that read it are the final gap test, the fathoming test of the search, the agreement test of decision 5a, the split
rule F1', the grouped stage (Theorem G.4), and the shortfall limit of section 5. Each reads the same variable. So S.1 to S.5 hold word for word with
the new `tau`, and S.2 says what it always said: a certified build is within `tau` of `OPT`. For a weight above 50 without a requested tolerance that is a
weaker statement than before: twice as wide at weight 100.

**Why the weight.** Decision 5b lets HiGHS accept an integer column within `1e-7` of its integer. That moves the bound by up to (objective sensitivity of the
column) x `1e-7`, and in a weighted score the sensitivity is proportional to the weight. A fixed `tau` therefore withheld certificates of optimal builds at
large weights: 8 of 1,376 plain requests on the pinned snapshot, with gaps from `1.27e-5` to `1.34e-5`. A Tchebycheff score is divided by `e + r + p`, so
its sensitivity does not grow with the weights.

**What it does not do.** `2e-7` is a measured allowance (the largest slack seen is `1.58e-7` per unit of weight), not a proved bound of the slack. A larger one
still withholds the certificate. The native options do not change: `mip_abs_gap = min(1e-9, tau / 4)` is `1e-9` for both values, and the integrality tolerance
stays `1e-7`. The downward shift of decision 5b is neither better nor worse detected than before, except that the absolute part of the shortfall limit,
`max(tau, 1e-9 max(1, |bound|))`, is `tau` and grows with it.

Measurement: `docs/stage3/precise-weight-tolerance.md`. Tests: `tests/physical/preciseTolerance.test.ts`.

---

## 19. Amendment of 2026-12-27: weight nodes without weight rows

Until this amendment every node stated its interval as rows on `weight`, a node across 3 kg used the zero line, and the root was split at 3 kg. Now:

- **Chord nodes.** On a clipped node `[lo', hi']` with `lo' < hi'` and `hi' > 3`, `l` is the emitted chord of `q` from `max(lo', 3)` to `hi'`
  (`secantOfPenalty`, kind `secant`). The text has no row on `weight` for the node. It states `ted <= eff_ergo - l(weight)` (`ted_def`) and
  `ted <= eff_ergo` (`ted_cap`), so the largest `ted` of a point is `eff_ergo - max(0, l(weight))`.
- **Exact nodes.** With `hi' <= 3` (the zero line) or `lo' = hi'` (a constant), and with a line the caller supplies, the text keeps the interval rows and
  the equality. `specializeFast.ts`, `emitStatistics`.
- **Search.** One root, no split at 3 kg (`rootInterval`). A split falls exactly on the weight of the found build when that weight lies inside the interval
  (more than `1e-9` of the width from both ends), otherwise in the middle 80 percent (`splitInterval`). Both halves are closed, so the node cover is unchanged.

**Lemma T, knee case.** *For `lo' < 3 < hi'` the emitted chord satisfies `l <= q` on `[lo', hi']`.* On `[3, hi']` this is Lemma T's concave case. The exact
chord starts at `q(3) = 0`, and the emitted line is at or below it at both ends with a positive slope, so `l(W) <= l(3) <= 0 = q(W)` for `W < 3`. QED

**What stays true.** Every claim about a node `N` is of one of two kinds, and both survive the removal of rows:

- *Bounds* (Lemma O, Theorem B). Every `B in F_phys` with `W(B) in N` lifts to a point of the text with `ted >= TED(B)` (Theorem L, TED node). The text has
  more points than before, so its maximum is still at least the best exact score in `N`. Nothing is claimed about the builds outside `N`.
- *Emptiness* (Theorem I). An infeasible text has no point, so no `B` with `W(B) in N` exists. The text can now be feasible because of a build outside `N`.
  Then `N` is not reported empty, which is the safe direction.

The veto rules (sections 6, 7 and 17) read "some solve of this node returned a point". That point is a point of the same rows, wherever its weight lies, so it
refutes an Infeasible of them as before. Relaxed edges, grouped slots and cuts do not touch these rows.

**Lemma W (outside builds).** *On a chord node let `L(W) = max(0, l*(W))`, with `l*` the exact chord. For every `W >= 0` outside the open interval
`(max(lo', 3), hi')`, `L(W) >= q(W)`.* *Proof.* For `W <= 3`, `q(W) = 0 <= L(W)`. For `W >= 3` outside the open interval, `q` is concave on `[3, inf)` and `l*`
is the line through two of its points, so `l* >= q` there. QED

So a build outside `N` never scores more in the model than exactly, up to the rounding of the emitted line (`shift`, at most about one ulp of `q`, plus the
slope's half ulp per kg). This is not needed for any certificate. It is why the search still ends: if a build from outside wins the node, its exact
score is at least the node's optimum, so with that build as the incumbent the node is within `tau` and closes. With the zero line on an exact node the lemma
fails (a heavy build would be charged nothing), which is why those nodes keep their rows. It also keeps Proposition I' as it was: an overswinging build
outside `N` overswings in the model too.

**The bound sanity guard.** `judge` and `withKept` compared the exact score of a verified build with the bound of its own node. For a build outside `N` the exact
score may exceed the bound with nothing wrong. Both now read TED as the smaller of the exact TED and what the node's model gives the build,
`eff - max(0, l(W))` (`axesInNode`, `modelledPenalty`), in exact rationals. The build is a point of the text with at least that value, so a correct bound is
never below it. For a build inside the node that is the exact score, as before. As before, the proof does not use the guard.

**Fast** builds the same text through the same emitter in plain doubles and runs the same search. It claims no more than before (`approximate`).

Measurement: `docs/stage3/window-free-nodes.md`. Tests: `tests/physical/windowFreeNodes.test.ts` (every node against the builds the oracle lists, and the
certificate when an outside build wins), `tests/physical/proof.rows.test.ts` (Lemma W on the emitted lines), `tests/physical/search.test.ts`. The test-only
occurrence model keeps its weight rows and its split at 3 kg, so it stays a different search (`tests/physical/countVsOccurrence.test.ts`).

## 20. Amendment of 2026-12-27: small matrix entries are kept

**What failed.** A3 says that two agreeing qualified solves are not wrong the same way. HiGHS 1.15.1 broke it on real requests: with presolve off, its default
`small_matrix_value` of `1e-9` and very uneven objective weights, all seeds could return the same wrong `Optimal` with an equal dual bound, and Precise certified it.

**The change.** Every physical solve sets `small_matrix_value` to `1e-12` (`NATIVE_SMALL_MATRIX_VALUE`), and `assessNativeResult` requires that value in force. All
failures found are gone with it. A1 and A3 stay assumptions, now about HiGHS with this option. The measurement is evidence for them, not a proof.

**The parsed model.** The emitted text is unchanged, and so is the readback comparison. HiGHS drops fewer entries on read, so a model with an entry between `1e-12`
and `1e-9` used to differ from its text and now matches it. HiGHS does not solve such a model reliably. So `assessNativeResult` leaves a solve unqualified when
the model HiGHS holds has a nonzero entry at or below `HIGHS_SMALL_MATRIX_VALUE = 1e-9`. The set of texts that can get a certificate is therefore the same as before.
Section 3.2 keeps `tau = 1e-9` as the limit its entries must exceed.

Measurement: `docs/stage3/dropped-cut-coefficients.md`. Tests: `tests/physical/solverDefects.test.ts`, `tests/physical/evidence.filtering.test.ts`,
`tests/physical/nativeProof.test.ts`.

## 21. Amendment of 2026-12-27: payoff endpoints settle their ties

The ergonomics and recoil solves of a payoff table now have the weights `(100, 1e-4, 1e-2)` and `(1e-3, 100, 1e-1)` (`PAYOFF_WEIGHTS`,
`src/solver/solver.ts`) in place of zeros next to the 100. The price solve keeps `(0, 0, 100)`.

- **Certificates.** Each endpoint is a weighted request like any other, so Theorem S applies to it with these weights. What it certifies is the optimum of the
  weighted score within `tau = 2e-5` (section 18), not the exact optimum of one axis.
- **From the weighted score to the axis.** Let `B` be the build of an endpoint with weight 100 on axis `a`, and `B*` one that is better on `a` by `d > 0` in
  score units of that axis. Then `100 d <= tau + g`, with `g` what the small weights give `B` over `B*`. At the recoil endpoint one recoil unit (0.1 percent) is
  worth 100, and the price term is `1e-4` per rouble, so `B` can only be worse by a unit if it is about a million roubles cheaper. At the ergonomics
  endpoint one point is worth 100 and the price term is `1e-5` per rouble: ten million roubles. TED is not a whole number of steps, so there a build 100,000
  roubles cheaper may win with up to 0.01 TED less.
- **The table.** It is still the best and worst of each axis over the three certified builds. The final solve takes it as an input (Theorem S with an
  ideal point), so its certificate does not depend on how ties were settled.
- **Proposition A** (section 16) needs recoil and price weights of 0, so its bound is off at the ergonomics endpoint. That is a loss of speed only.
- **Grouped slots** (section 17) are now used at the endpoints. They stayed out because another tied build changes the table. Theorem G never needed that
  exception.

Measurement and the choice of the weights: `docs/stage3/sweet-spot.md`, "Ties at the endpoints".

## 22. Amendment of 2026-12-28: the tight grouped text

Production Precise now solves a second form of the grouped text (section 17) before the first. The *plain* form is the text of section 17, byte for byte.
The *tight* form (`groupedSlotRelaxation('tight')`) differs from it in two places. Fast solves the tight form where it solved the plain one. The relaxed-edge
and integer texts are unchanged. Measurement and reasons: `docs/stage3/model-tightening.md`.

**The text.** Take the plain grouped text and change this:

- *Conflict rows.* The cliques of `cliqueCover` are replaced by the sets of `conflictCliquesOf` (`src/solver/physical/exclusions.ts`), written in the same
  way: `sum_{t in Q} pres_t <= 1`. A presence column `z_t` that no row reads any more is not declared, nor are its two link rows.
- *Flows.* When only one slot group `S` holds the child group `K`, the column `f_K_S` and the parentage row of `K` are left out. `sum_{t in K} n_t` takes the
  place of `f_K_S` in the capacity row and in the slot-conflict rows of `S`.

All new coefficients are small exact integers `>= 1` and all new right-hand sides are integers. Nothing is rounded, no coefficient is near the matrix filter, and
Lemma H and the padding are not touched. All are 1 with one exception: a counted template `t` with `U_t = 1` that closes a slot it fits itself. Then `pres_t` is `n_t`, and
its slot-conflict row reads `n_t` in the occupancy and in the presence term, which merge into `1 + bound >= 2` (`bound` is the occupancy bound of the slot). Every padded
row is the same line of text (`tests/physical/tightSlots.test.ts`).

**Exclusion.** Let `X` be the smallest symmetric relation on `T_act \ {0}` with these pairs `(a, b)`, `a != b`:

- *(X0)* the pair is a listed template conflict;
- *(X1)* `a` fits no slot of the receiver, and every owner of a slot that holds `a` is related to `b`;
- *(X2)* for every owner `p` of a slot that holds `a` and every owner `q` of a slot that holds `b`: if `p != q`, then `(p, q)` is in `X`; if `p = q`, then
  `U_p = 1`, exactly one slot of `p` holds `a`, exactly one holds `b`, and it is the same slot.

The receiver is an owner like any other in (X2), with `U_0 = 1`. It is related to nothing. `X'` is the same relation without (X0).

**Lemma X (excluded pairs are never installed together).** *Take a point of the relaxed-edge text whose `n_t` are integers. If `(a, b)` is in `X`, then
`n_a = 0` or `n_b = 0`. For a pair in `X'` this follows from the assignment rows and the column bounds alone.*

*Proof.* Induction on the step at which the pair enters the relation. Suppose `n_a >= 1` and `n_b >= 1`. By the parentage row of `a`, some slot `rho` that
holds `a` has `e_rho_a > 0`. By the capacity row its owner has a positive count, so a count of at least 1. The same holds for `b`.

*(X0)* The conflict row that covers the pair says `pres_a + pres_b <= 1`, and `pres_t = 1` when `n_t >= 1`. Contradiction.

*(X1)* An owner `p` of a slot that holds `a` has `n_p >= 1`, and `(p, b)` entered earlier. So `n_b = 0`. Contradiction.

*(X2)* Let `P` be the set of owners `p` with `n_p >= 1` that have a slot holding `a`, and `Q` the same set for `b`. Both are nonempty. For `p` in `P` and `q` in
`Q` with `p != q` the pair `(p, q)` entered earlier, so not both counts are positive. Contradiction. So `P = Q = {p}` for one owner `p`. All positive edges into `a`
then come from slots of `p`, and there is one such slot `rho`, with `e_rho_a = n_a >= 1`. The same slot has `e_rho_b = n_b >= 1`. Its capacity is
`n_p <= U_p = 1`. Contradiction.

Pairs of `X'` never use (X0), so their proof reads no conflict row. QED

**Lemma X' (the merged rows say what the listed pairs say).** *On integer counts, with the assignment rows, the rows of `conflictCliquesOf` hold iff
no listed conflict pair is installed together.*

*Proof.* Every set `Q` is a clique of `X`: `coverConflicts` adds a template only when it is related to all members. By Lemma X at most one member has a positive
count when no listed pair is installed together, so the row holds. Conversely, `coverConflicts` goes through all listed pairs of active templates. A pair in `X'` is excluded by the
assignment rows. Any other pair is a member pair of some `Q`, and its row forbids it. QED

**Lemma G' (one slot group, no flow column).** *Let only `S` hold `K`. Leaving out `f_K_S` as above changes neither the values the other columns can take nor
the objective.*

*Proof.* The parentage row of `K` is `f_K_S = sum_{t in K} n_t`, so the column has exactly one value for given counts, and replacing it by that sum changes no
other row. Its bounds must follow from the rest. The sum is `>= 0`. It is `<= sum_{t in K} U_t` by the column bounds, and `<= sum_{rho in S} U_owner(rho)` by the capacity
row, whose other terms are `>= 0`. The objective does not read flows. QED

**Theorem X (the tight stage).**

1. *Same optimum.* On integer counts the tight and the plain form allow the same counts and the same values of all axis columns (Lemmas X' and G'), and the
   objective reads nothing else. So a bound of one is a bound of the other. With counts allowed to be fractional the tight form may be smaller. That is the point of it,
   and Theorem B never uses it.
2. *Sound certificates.* Every physical build of the node lifts into the integer text, whose counts are integers, so into the tight text with the same
   objective. Theorem G holds with "tight" in place of "grouped" in all five items: same padded rows, same qualification of the readback against the text that was
   solved, same second opinion on the same text, no Infeasible verdict accepted, `usefulBound` required, its verified build kept against the later texts.
3. *Reconstruction.* `GroupedSlots.expand` rounds the counts to integers under the same tolerance as before and then sets the omitted flow to the sum of the
   rounded counts. That is integer arithmetic. The edges it returns are decoded, validated and scored exactly from the item data, as in Theorem G.2. No
   published number is read from an omitted column.
4. *No certificate is lost, time apart.* When the tight text does not settle or split the node, the plain grouped text is solved next, and then the texts of
   section 7. These are the solves production made before this amendment, on the same bytes with the same seeds. What the tight stage found
   can only withhold a certificate, by refuting a bound below a verified build. When both forms are the same text it is solved once.

S.1 to S.5 hold as stated, now with up to four texts of a node. No native assumption is added. A1 and A3 are also read for the tight texts.

**Not done.** Only flows are substituted. The columns that carry the objective (`total_obj`, `ergo_axis`, `rec_axis`) are also defined by one equality each, and
leaving them out is exact on paper too. In floating point it made HiGHS return wrong optima with agreeing seeds, so A3 failed. The stage 3 note has the cases.

Tests: `tests/physical/exclusions.test.ts` (the rows against every tree of 400 random part graphs), `tests/physical/tightSlots.test.ts` (same optimum, the lifted point
satisfies every row of the integer text, fallback order, the refutation), `reference/harness/preciseGroupedSlots.differential.test.ts` (against the oracle).

## 23. Amendment of 2026-12-28: a floor on TED, the weight ladder and transfers between floors

A solve may now have a floor `theta` on TED (`SolveParams.minTed`). It is not a request option. TrueErgo Explore steps it (`docs/stage3/ted-axis-explore.md`).
Prevent Overswing is the floor 0, and with both the higher one binds (`tedFloorOf`, `trueErgo.ts`). The validator judges the two separately, so a mistake in that
merge would reject a build, never accept one (`MIN_TED_NOT_MET`, `OVERSWING_PREVENTED`).

**The floor row.** `lim_overswing` states `ted >= theta`, with `theta` as an exact double. By Theorem L every build lifts to a point with `ted >= TED(B)`, so a build
with `TED(B) >= theta` meets the row. The row is constructed (`emitExact`): the native proof checks that the right-hand side HiGHS holds is at most `theta`.

**Lemma D (weight cap).** *For `mu >= 0` let `M(mu)` be the largest `raw ergonomics + mu W` over the part trees of the domain, and `f >= 0` the gear factor. Every
build with `TED >= theta` has `q(W) + f mu W <= f M(mu) - theta` or `q(W) <= -theta`.* *Proof.* Let `r` be its raw ergonomics, so `r <= M(mu) - mu W`. If its effective
ergonomics is 0, `TED = -q(W) >= theta` is the second case. Otherwise it is at most `f r`, because the clamps at 100 only lower it and the clamp at 0 does not
bind, and `theta <= f r - q(W) <= f M(mu) - f mu W - q(W)`. QED With `mu = 0` the clamp of raw ergonomics also gives `r <= 100`.

Both left sides grow with `W`, so each inequality caps `W`, and the larger of the two caps holds for every build. `tedWeightCap` (`weightCap.ts`) computes `M(mu)`
over exact integers and takes the least cap over several `mu`. Conflicts and supply are ignored, which only raises `M`. A root is found in doubles and used only
where the inequality "left side at least right side" holds in exact rationals. At 3 kg the closed form cancels and can land a hair low, so this check also covers weights up to 3 kg.
The cap clips the root of the weight search. It applies to a `minTed` request only: Prevent Overswing alone keeps the nodes it had.

**The ladder.** A step of a sweep states the penalty over the whole weight range in one model (`ladder.ts`, `emitLadder`), in place of one chord per node. The knots
`(w_0, q_0), ..., (w_n, q_n)` start at `w_0 = base + knee`, with `s_k`, `free` in `[0, 1]` and `z_k` binary:

    lad_weight    weight - knee free - sum (w_k - w_(k-1)) s_k  =  base
    ted_def       ted - eff_ergo + sum (q_k - q_(k-1)) s_k     <=  -q_0
    lad_full_k    s_k >= z_k                                        k = 1 .. n-1
    lad_open_k    z_k >= s_(k+1)                                    k = 1 .. n-1

**Lemma K (ladder).** *Let `base <= W_min`, `w_n >= W_max`, the knots ascend, `q_k <= q(w_k)`, no rung cross 3 kg, and `q_0 = 0` when `knee > 0`. Then every build
with `W` in `[W_min, W_max]` lifts to a point of the rows with `ted >= TED(B)`.* *Proof.* Fill `free` first, then the rungs in order, until the weight is `W`. That is
possible because `base <= W <= w_n`. Set `z_k = 1` exactly when `s_k = 1`. The rows hold with `ted = eff_ergo - L(W)`, where `L` is 0 on the free range and
interpolates the knots above it. The free range ends at or below 3 kg, where `q = 0`. Between two knots at or above 3 kg `q` is concave and `L` is a chord of points on or
below it, so `L <= q`. QED

- **Coverage is part of the lemma.** Without `w_n >= W_max` a build above the last knot has no point and the certificate is false. The weight range `[3, 3 + 4e-6]` kg
  showed it: a ladder that dropped the narrow last rung certified 50 where the optimum is 55.
- **The knee needs no binary.** A point that fills a rung before `free` is charged at least as much for the same weight. It adds nothing to the maximum.
- **What HiGHS holds is what is proved.** `proveLadder` checks the lemma's conditions in exact rationals when the text is written. The readback alone would pass a
  ladder that was already wrong in the text, so `parsedLadderFault` (`nativeProof.ts`) rebuilds the knots from the parsed coefficients and checks the
  conditions again, with the column domains, the continuity of `free` and `s_k`, the shape of every row, and that no other row and no objective reads a ladder column. A solve that fails is
  unqualified and proves nothing. The weight range comes from the proof record.
- **Search.** `runLadderSearch` has one live node. A build whose exact TED is lower than its TED in the model gets a knot at its weight, where the envelope is then exact up to
  the knot's rounding (`2^-44` points). A bound of a coarser ladder stays valid. The rules for settled verdicts, second opinions and the relaxation check are those of a node.

**Floor cuts.** The row tolerance admits a point whose exact TED misses `theta` by about `1e-8`, and the validator rejects it. No split or knot removes such a point.
When a build fails only the floor and by at most `1e-5`, `floorCut.ts` cuts its multiset of parts (Lemma C on the count columns) and solves the node again, at most 32 times per request.
TED reads only ergonomics and weight, sums over the installed parts. Every placement of that multiset therefore misses the floor too, and every higher floor.

**With the tight text (section 22).** Precise solves the tight and then the plain grouped text of a ladder model, as of any node. Theorem X holds with the ladder rows and the
floor cuts added. The ladder rows read `weight`, `ted`, `eff_ergo` and their own columns, and a cut reads counts. The tight form changes only the conflict rows, the
presence columns and the flows, so these rows are the same lines in every text, and on integer counts they remove the same points from each. The proof of Lemma X reads
assignment rows, conflict rows and column bounds, which stay. Lemma K fills the ladder from the weight alone, so a build that lifts into the tight text lifts into it with the ladder.
`parsedLadderFault` and the check of the padded rows run on the readback of the text that was solved, the tight one included.

**Proposition T (transfer between floors).** *Fix the domain and the objective. (i) An upper bound proved at floor `s` holds at every floor `t >= s`. (ii) If no build meets `s`,
none meets `t >= s`. (iii) A verified build with exact `TED >= t` whose exact score is within `tau` of such a bound is a certified optimum at `t`.* *Proof.* The
builds of floor `t` are a subset of the builds of floor `s`. That gives (i) and (ii), and (iii) is the definition of the certificate. QED

`TedFloorSweep` (`tedSweep.ts`) stores each fact with its exact rational floor under its domain and objective, and reads it only at that floor or a higher one. The
order of the floors therefore cannot make a transfer false. `sweepTedFloors` sorts them so that more transfers apply. A request field the class does not know counts as
domain, so a new option separates the facts and cannot mix them. A build that beats a stored bound by more than the tolerance refutes the bound, and the floor is solved. The answer
records its kind, both floors and the bound (`PreciseSummary.transfer`).

**Tests.** `tests/physical/tedLadder.test.ts` (conditions of Lemma K; 16 faults planted in the text and the readback at once, in the integer and in the tight text; equal rows in both), `tests/physical/tedFloor.test.ts` (both
models, sweeps and the weight cap against every build the oracle lists; the narrow rung; descending floors), `tests/physical/tedBoundary.pinned.test.ts` (floors within `1e-6` of a
real build's TED), `tests/physical/validate.test.ts`.
