# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Tarkov Weapon Mod Optimizer finds mathematically optimal weapon builds for Escape from Tarkov using constraint optimization. It models slot compatibility, item conflicts, and multi-objective tradeoffs (ergonomics, recoil, price) as a **linear program with integrality-like structure**, solved in the browser via **HiGHS**.

The project has **two parallel implementations**:
1. **Streamlit app** (root-level Python) — OR-Tools **CP-SAT** solver, distributable as PyInstaller executable
2. **React frontend** (`frontend/`) — **HiGHS WASM** running client-side in a Web Worker (no backend), deployed to GitHub Pages

## Development Commands

### Streamlit App (Python)
```bash
pixi run start                    # Launches on localhost:8501
# Or: streamlit run app.py
# Or: pip install -r requirements.txt && streamlit run app.py
```

### React Frontend
```bash
npm install --prefix frontend     # Install dependencies
npm run dev --prefix frontend     # Vite dev server with HMR
npm run build --prefix frontend   # Production build (tsc + vite) → frontend/dist/
npm run lint --prefix frontend    # ESLint
npm run preview --prefix frontend # Preview production build
npm run update:tasks --prefix frontend # Refresh public/tasks.json, the saved copy of the Gunsmith tasks, from tarkov.dev
```

### Verification Tests
```bash
cd frontend && npm run test:unit           # tests/**/*.test.ts (node:test): physical model, native build, runtime, UI helpers, pinned-capture tests
cd frontend && npm run test:fast           # test:unit without tests/physical and tests/solver, the two slow folders
cd frontend && npm run test:reference      # independent reference: exact-rational oracle, ledger, differential harness + ratchet (frontend/reference/README.md)
cd frontend && for c in app node reference tests benchmarks; do npx tsc --noEmit -p tsconfig.$c.json; done   # root tsconfig.json has files: []
```

Pinned-capture tests skip unless `frontend/benchmarks/snapshot.json` (SHA-256 `219443b4...`, ADR 0013 section 1) is restored from its hashed artifact; it is never regenerated. `reference/harness/baseline.json` is a ratchet: a passing case must keep passing. Every test and benchmark solves through the pinned native loader (`src/solver/native/`); the npm `highs` package is not a dependency.

`frontend/reference/` is the independent oracle used to verify the solver (ADR 0010/0013). It must never import production code (enforced by `reference/independence.test.ts`; only `*.differential.test.ts` may, as the system under test). Its pinned raw JSON API documents under `reference/source/raw/` are gitignored; only `raw/manifest.json` is committed.

### PyInstaller Executable
```bash
# See tarkov-optimizer.spec or .github/workflows/build.yml for full command
# Entry point: launcher.py → bundles app.py, weapon_optimizer.py, queries.py, i18n.py, locales/
```

## Architecture

### React Frontend (Active Development)

The frontend runs entirely in the browser with no backend:

**Data Flow:**
```
UI Component → api/client.ts → Web Worker (solver.worker.ts) → solver.ts → HiGHS WASM
                                     ↕
                              dataService.ts → tarkov.dev JSON API (via fetch)
                                     ↕
                              IndexedDB (browser cache)
```

**Solver Pipeline (`frontend/src/solver/`):**
1. `dataService.ts` — Fetches guns/mods from tarkov.dev (JSON API via `jsonApiAdapter.ts`, GraphQL as fallback), builds `ItemLookup`, caches in IndexedDB
2. `compatibilityMap.ts` — BFS traversal from weapon to discover all reachable mods and slot relationships
3. `physical/` — the model (ADR 0013): `preparePhysicalWeapon` builds the per-gun blueprint (templates, slots, occurrences), `prepareSubproblemDomain` applies the request (acquisition, filters, stash) as immutable masks, then one of two count models over candidate slot edges is written as LP text and solved on the pinned build:
   - **Precise** (`solvePrecise.ts`, `specializeCount.ts`): every row through the proof layer, presolve off, a second solve with another seed before any certificate (a third seed on disagreement); answers are certified (`certified_optimal` / `certified_infeasible`). Interchangeable slots are grouped first (`groupedSlots.ts`): that text may only settle or split a node on an optimum, and emptiness is proved on the ungrouped texts only (`docs/stage3/precise-grouped-slots.md`).
   - **Frontier DP** (`frontier/`, ADR 0014): an eligible Precise request goes here first (`eligibility.ts` has one row per `SolveParams` field). A finished run certifies an exact
     optimum or emptiness (`proof_authority: 'frontier_dp_closure'`, gap 0). A refusal, a limit (`fuse.ts`) or a validator rejection sends the request to the Precise MILP (`native_two_seed`).
     One Explore curve uses one solver. `SolveParams.exactSolver: { kind: 'milp' }` forces the MILP; MILP tests need it. See `docs/stage3/frontier-dp.md`.
   - **Fast** (`solveFast.ts`, `specializeFast.ts`): the same domain in plain doubles, one copy per part unless `allowRepeatedParts`; always `approximate`. Interchangeable slots are grouped too, for the final Sweet Spot solve and default-tolerance TED solves, payoff-table endpoints included, never for Explore (`docs/stage3/fast-grouped-slots.md`).
   - TrueErgo / Prevent Overswing run a spatial search over total weight (secant bounds of the weight penalty) on whichever model runs; neither upgrades Fast to Precise. A node with a secant does not restrict the weight, so its winner may lie outside the node (`docs/stage3/window-free-nodes.md`).
   - Nothing is published unless the exact validator (`physical/validate.ts`) accepts the build; statuses and reasons come from `physical/outcome.ts`.
   - Acyclic part graphs are assumed (no gun has a cycle); a cycle reachable from the receiver makes `preparePhysicalWeapon` throw an internal error (`CYCLIC_PART_GRAPH`).
4. `domainFields.ts` — the **request domain**: the one table of the request fields that say what is asked (constraints, filters, model flags, acquisition). `SolveParams`, the Explore base, the MOA-floor witness scope and the reuse key are derived from it. To add a request option, add its wire field to `OptimizeRequest` (`types.ts`) and a row here; the compiler names whatever else must change. `api/requestDomain.ts` builds the wire requests from the UI controls (Optimize, Explore, MOA floor, Gunsmith).
   A request with `loaded_round` is the same request asked of a derived lookup (`loadedGun.ts`): magazines and chambers are full, and the solver core does not know about rounds. The published figures are the unloaded gun's; `loaded_ted` is the one that was solved for. A gun with a box magazine is given one round in the chamber, so **a new open-bolt gun needs a line in `chambers.ts`**, and so does a new gun without a magazine (`docs/adr/amendments/2026-12-31-loaded-gun-weight.md`).
5. `precisionMode.ts` — Auto: Precise for every plain request; for TrueErgo / Prevent Overswing, Precise up to 3,000 candidate edges (`AUTO_PRECISE_MAX_TED_EDGES`), Fast above. An Explore curve is always Precise (`docs/stage3/explore-auto-precise.md`). With TrueErgo the ergonomics axis of a curve is TED: a step sets `SolveParams.minTed` (not a request field) and the steps share a `TedFloorSweep` (`physical/tedSweep.ts`), which solves with a weight ladder instead of weight nodes (`docs/stage3/ted-axis-explore.md`).
6. `solver.ts` — `solve` / `computeIdealPoint`: runs Precise or Fast and assembles the `OptimizeResponse` (instances, placements, provenance, exact stats, the Tchebycheff payoff table). `trueErgo.ts` holds the shared TED formulas.
7. `solver.worker.ts` → `workerRuntime.ts` — request guards (epoch deadline, out-of-band cancel), stash validation, caches; Explore (`paretoExplorer.ts` schedule + `exploreSweep.ts` classification) and the MOA floor (`moaFloor.ts`)

**API Client (`api/client.ts`):** All `getInfo`, `optimize`, `explore`, etc. communicate via `postMessage` to the Web Worker — not HTTP. Signatures stay stable so UI code does not depend on transport.

**HiGHS WASM assets:** a pinned, reproducible HiGHS 1.16.1 build (`frontend/vendor/highs/README.md`); `public/highs.js` and `highs.wasm` are served from the site origin (`setHighsBaseUrl`) and SHA-checked by `src/solver/native/loadHighs.ts` against the committed manifest. There is no stock fallback.

**UI Stack:**
- React 19 + TypeScript + Vite
- Ant Design 6; `src/theme/themes.ts` lists the 4 dark and 2 light themes and `antdTheme.ts` turns one into the ConfigProvider theme (accents exactly as the palette declares them, and `lg` moved to 1024px)
- recharts for Pareto frontier visualization
- `TernaryPlot.tsx` — Barycentric coordinate widget for 3-way weight adjustment (ergo/recoil/price)
- i18next for 16 languages, translations in `frontend/public/locales/*.json`

**Key Frontend Directories:**
- `components/optimize/` — Single build optimization panel and results
- `components/explore/` — Pareto frontier exploration UI
- `components/gunsmith/` — Gunsmith task optimization
- `components/common/` — Shared UI: WeaponSelector, LevelConfig, ModFilter, TernaryPlot, BuildSummary, BuildManifest. Pane content is flush: `Section` / `CollapsibleSection` or a `.band` closed by a hairline, never a floating Card. An on/off setting is a `SwitchRow`, never an On|Off `Segmented`
- `components/icons/` — every UI icon: 16x16 grid, round 1.5 stroke, `currentColor` (`Icon.tsx` is the wrapper). `antdIcons.tsx` hands the same icons to antd's own controls through `ConfigProvider`. ESLint rejects `@ant-design/icons` in `src/`
- `layouts/` — `ResponsiveLayout`: the split-pane workbench. From 1024px a full-height settings rail beside an open results canvas, each with its own scroll; below that one column. The canvas has no maximum width. From 1920px (antd's `xxxl`) Explore splits it again and puts the points list or the viewed build beside the chart. It renders the only primary Run button, pinned under the rail or to the bottom of the screen

### Streamlit App (Python, Root Level)

- `app.py` — Streamlit UI, sidebar config, tabs (optimize/explore/gunsmith)
- `weapon_optimizer.py` — Core CP-SAT solver: BFS compatibility mapping + OR-Tools MIP model
- `queries.py` — GraphQL queries for guns and mods from Tarkov.dev API
- `i18n.py` — Python i18n module
- `launcher.py` — PyInstaller entry point with browser auto-open
- `locales/` — Translation JSON files (16 languages)

### Solver Model (Both Implementations)

**Constraints:** Slot capacity, connectivity (child requires a selected parent along the slot graph), conflict exclusion, exactly one accessible naked gun or preset base (never a free receiver), availability (trader levels, flea market, player level, barters), preset and owned supply, and limits on price, ergonomics, vertical recoil, recoil sum, mag capacity, sighting range, weight, MOA.

**Objective:** Weighted combination (or augmented Tchebycheff) of ergonomics or TED, recoil modifier contribution, and price. The web model (`frontend/src/solver/physical/`) is the reference; the Python CP-SAT model is not kept in parity.

## Data Source

All weapon/mod data comes from **tarkov.dev**, via the **JSON API** (`https://json.tarkov.dev`).
- Game modes: `regular`, `pve`
- Languages: en, ru, zh, es, de, fr, it, ja, ko, pl, pt, tr, cs, hu, ro, sk

**The GraphQL API (`https://api.tarkov.dev/graphql`) is down** — it has returned
`422 {"errors":["GraphQL server unavailable. Try again later."]}` for every request since
2026-07-21 (upstream issue [the-hideout/tarkov-api#474](https://github.com/the-hideout/tarkov-api/issues/474),
still open with no ETA). tarkov.dev's own site does not use GraphQL either; it reads the JSON API
(see their `src/modules/api-request.mjs`).

`frontend/src/solver/jsonApiAdapter.ts` reshapes JSON API documents into the exact shape the old
GraphQL queries returned, so every extractor in `dataService.ts` is unchanged. `fetchAllData` tries
the JSON API first and falls back to GraphQL. Things the adapter has to reconcile:
- Names/short names/slot names/category names are **translation keys**; real strings live in a
  sibling `<path>_<lang>` document (resolution order: requested lang → English → the key).
- `buyFor` does not exist — trader offers come from `buyFromTrader`, and the flea offer is
  synthesized the same way tarkov-api's items datasource does (skipped for `noFlea` items or when
  `lastLowPrice` is absent; priced `avg24hPrice || lastLowPrice`; `source: 'fleaMarket'`).
- `bartersFor` does not exist — barters are a separate document, indexed by the item they offer;
  GraphQL's `level` is `minTraderLevel`.
- `bsgCategory` does not exist — `categories[0]` is the item's own category and the array is
  exactly its parent chain. `handbookCategories` are IDs into a sibling document.
- Presets, `defaultPreset`, `containsItems[].item` and `conflictingItems[]` are **IDs**, and get
  dereferenced/rewrapped into the objects the extractors expect.
- GraphQL's `imageLink` is a deprecated alias for `inspectImageLink` (not `gridImageLink`).

**The Python/Streamlit app still queries GraphQL and is therefore non-functional** until either
the upstream API returns or `queries.py` gets the same treatment.

**Gunsmith tasks** (`gunsmithTasks.ts`) are the `buildWeapon` objectives of the live `<mode>/tasks` document, cached like the item data.
`public/tasks.json` is a saved copy in the same shape, shown with a notice when the live document cannot be read; never edit it by hand.
Requirements the optimizer has no data for (inventory size) are shown to the player as things to check in the game. The Python app reads the
root `tasks.json`, which is not refreshed.

## CI/CD

- `.github/workflows/deploy.yml` — GitHub Pages. Two jobs run on every PR to `master`, every `v*` tag push and every manual dispatch, on Node 26: `build` (`npm ci` + `npm run build`, which includes `tsc`) and `test` (`npm run lint` + the unit tests). A push to `master` runs nothing, because the PR already ran the same checks. Tags and dispatches always run the full `test:unit`. A PR runs it only when it changes a path in `solver_paths` in that file (solver, API client, solver tests and their fixtures, `reference/`, HiGHS files, `public/tasks.json`, dependencies, build config, the workflow itself), and `test:fast` otherwise. A new input of `tests/physical` or `tests/solver` must be added to `solver_paths`. The pinned-capture tests skip there because the captures are not in the repository, and `test:reference` still runs only locally. The `deploy` job needs both, and runs only on a `v*` tag push or a manual dispatch, so **a merge to `master` does not change the live site**. A manual dispatch deploys the ref it is started on, including unreleased commits on `master`. The `github-pages` environment (repository Settings → Environments) decides which refs may deploy: it must allow the branch `master` and the tag pattern `v*`, or the `deploy` job fails. (The `frontend-only-ghpages` branch is abandoned.)
- `.github/workflows/docker.yml` — **runs on every `v*` tag push**: builds the multi-arch frontend image and publishes it to `ghcr.io/<owner>/tarkov-optimizer-frontend` (semver + `sha-` tags). So step 8 of the release checklist publishes an image and deploys the site. A manual dispatch from a branch publishes `<branch>` and `sha-` tags only.
- `.github/workflows/build.yml` — PyInstaller executables + GitHub Release. **Manual dispatch only**: its `v*` tag trigger is commented out while executable builds are paused, and its actions are still on the pre-Node-24 versions.
- `.github/dependabot.yml` — monthly PRs for GitHub Actions versions and for npm in `frontend/` (minor and patch bumps in one grouped PR; packages that only install together are grouped; TypeScript majors are ignored until `typescript-eslint` supports them).

## Internationalization

16 languages supported. Translation files:
- React: `frontend/public/locales/{lang}.json`
- Streamlit: `locales/{lang}.json`

When adding translations, add keys to `zh.json` first (source of truth), then sync to all 16 locale files.

## Versioning & Release Workflow

**Versioning strategy:** Semantic versioning (`vMAJOR.MINOR.PATCH`).
- **MAJOR** — architectural changes (e.g. Python→Web, solver engine swap)
- **MINOR** — new user-facing features (new constraints, UI panels, integrations)
- **PATCH** — bug fixes, solver accuracy fixes, styling tweaks

**Current version:** defined in `frontend/package.json` `"version"` field and `frontend/index.html` `<title>` tag.

**Release checklist** (when user says "update changelog, commit, bump version, and push"):
1. Update `CHANGELOG.md` at repo root — add entries under `[vX.Y.Z] — YYYY-MM-DD`
2. Copy `CHANGELOG.md` → `frontend/public/CHANGELOG.md` (served to the changelog modal)
3. Bump `"version"` in `frontend/package.json`
4. Update `<title>` in `frontend/index.html` to include version
5. Run i18n sync: programmatically find missing keys in `en.json` vs all other locale files, patch missing keys with English fallbacks
6. Stage all changed files, commit with message: `feat: vX.Y.Z — <summary>`
7. Create git tag: `git tag vX.Y.Z`
8. Push the commit, then only the new tag: `git push && git push origin vX.Y.Z`. The tag push deploys GitHub Pages (`deploy.yml`) and publishes the Docker image (`docker.yml`). Do not use `git push --tags`: every `v*` tag it pushes would deploy

**Changelog format** (Keep a Changelog style):
```
## [vX.Y.Z] — YYYY-MM-DD
### Added / Changed / Fixed / Removed
- Description of change
```

Only include web app (v2.0.0+) history in the changelog. Pre-web-app Python versions are not tracked.

## Pre-Commit Checklist

- Run `npm run build --prefix frontend` (`tsc -b` over every tsconfig, including tests, reference and benchmarks) and fix all TypeScript errors before committing.
- Sync i18n: ensure all locale files in `frontend/public/locales/` have the same keys as `zh.json`. Fill missing keys with English fallbacks.

## Common Pitfalls

- **HiGHS failures**: a native failure is a typed `SolverError`, never a result; `discardNativeHighs()` drops the shared instance so the next call re-instantiates. HiGHS presolve has produced false answers (`tests/physical/solverDefects/`), so physical solves run with presolve off.
- **Recoil is a modifier, not absolute**: The model optimizes summed **recoil modifiers**; displayed vertical/horizontal recoil are `naked_recoil * (1 + totalRecoilMod)`. Hard caps on final vertical recoil must be converted when building constraints.
- **Preset handling**: Preset counts are explicit (`{itemId, count}`, no default of 1); preset-supplied and owned copies cost nothing extra, and provenance is per occurrence.
- **Model changes**: run `npm run test:reference`; the differential harness compares production with the independent oracle on every ledger case.
- **Hardcoded colors**: Use antd theme tokens (`token.colorPrimary`, etc.) for dark/light mode compatibility. ESLint rejects hex values outside `src/theme/` and antd colour names on `<Tag>`: use `StatusTag`, `RuleTag` and, for numbers, `Stat` (`components/common/`).
- **Worker state**: The Web Worker caches data per `lang:gameMode` key — changing language/mode triggers a fresh data load.
- **CSP**: the production build carries a `Content-Security-Policy` meta tag generated by the `contentSecurityPolicy` plugin in `frontend/vite.config.ts` (the dev server has none). A new external host (API, images, fonts) must be added to its policy. The inline theme script's SHA-256 is computed at build time, and the build fails if `index.html` gains another inline script.
- **`backend/` directory is empty/legacy** — actual backend logic is in root-level Python files, not in `backend/app/`.

## Agent skills

### Issue tracker

GitHub Issues on `AhaiMk01/tarkov-weapon-optimizer`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
