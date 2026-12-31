# Amendment: a loaded gun is the same model on other weights

Status: **the choice of round, the full capacity, the round in the chamber and the list of guns without one are owner decisions (2026-12-31); the rest
is the implementation's proposal, awaiting the owner's review.** It extends the request domain (ADR 0013 section 5) with one field and leaves every
decision about the model, its bounds and its proofs as it is.

## Decision being recorded

A player can ask for a build that is ranked and limited as it will be used: loaded with a round they picked. The request field is `loaded_round`, a
round id.

- **A loaded request is the ordinary request asked of derived data.** For the gun and the round, `loadGun` (`src/solver/loadedGun.ts`) gives a lookup
  in which each magazine weighs `empty weight + rounds held x round weight` and has the capacity `rounds held`, and the receiver weighs
  `its weight + chambered rounds x round weight`. Precise, Fast, the frontier DP, the bounds and the validator read that lookup like any other.
- **Rounds held.** A magazine that takes the round holds its capacity, and any other holds nothing. There is no partial fill.
- **A magazine is asked for, and no slot changes.** If any reachable magazine takes the round, `min_mag_capacity` is at least 1. By interpretation 7
  (`frontend/reference/INTERPRETATIONS.md`) that means some installed part has that capacity. An optional slot stays optional.
- **One definition.** The summary adds up the same numbers (`GunRound.magazines` and `GunRound.chambered`) over the installed parts, so what it shows
  is what the search weighed, with one magazine, several, or one beneath another part.
- **Total weight.** `W` in TED, in Prevent Overswing and in `max_weight` is therefore the loaded weight. The app sends no `max_weight` with a
  round: only Gunsmith tasks have one, and a Gunsmith search is always asked of the unloaded gun.
- **A round is only a weight.** It is no part of the build, has no offer and no price, and is in no slot. ADR 0013 section 4A and interpretation 15,
  which keep ammunition out of the build domain, still hold.
- **Published figures are the unloaded gun's.** The response also carries `final_stats.loaded_ted`, the TED the request was solved for, and
  `final_stats.loaded_round`. The summary shows that TED, so it has the sign the search decided on. For another round it works the TED out. A point of a
  TED curve carries it as `ted`, marked `loaded` and rounded for the chart, and unrounded for the summary.
- **Without the field nothing changes.** The derived lookup is not built, the reuse key and the witness scope have no new entry.
- **A MOA-floor witness records what was asked.** Its `min_mag_capacity` is the caller's, `null` when there was none. `loaded_round` in the same scope
  says that a magazine was needed.
- **One capacity is corrected, with and without the field.** The source gives the capacity of the MSGL's cylinder as 0. `extractModStats`
  (`src/solver/dataService.ts`) counts its ammunition slots instead, so it holds 6. Before, an unloaded MSGL with `min_mag_capacity` from 1 to 6 had no
  build. Interpretation 19 is the same rule in the reference.

The round must fit: the gun's own list decides, and where the source leaves that list empty (21 guns), the lists of its magazines. Any other round is an
`INVALID_REQUEST`. A magazine whose list is empty takes no round: the source has one, the 6 mm airsoft magazine of the AR-15, and a loaded gun never counts
it as a magazine. A magazine with no list at all exists only in hand-made data, and takes every round of the gun. An unloaded search reads the capacity
alone, as before, so there the airsoft magazine still counts as 30 rounds.

## The round in the chamber

The source says nothing about chambers or bolts. The rule:

- A gun with a box, tube, drum or belt holds one round besides it.
- A gun whose magazine is a cylinder holds none besides it: the positions of the cylinder are the chambers.
- `src/solver/chambers.ts` lists the exceptions by gun id: the open-bolt guns, which hold none, and the guns without a magazine, with the number of their
  chambers. **A new open-bolt gun needs a line there.** Without one its loaded weight is one round too high.
- A gun without a magazine and without a line cannot be loaded, and the app says so: the signal and flare cartridges, and the RShG-2, whose rocket the
  source does not describe as a round.

## Why this is exact

The proofs hold for every lookup: they assume nothing about where a part's or the receiver's weight comes from. The derived weight is rounded to 6
decimals. The source gives at most 4, so this removes only the floating-point noise of the sum. The frontier DP is exact without it, but its coordinates
pack short decimals more tightly.

Asking for a magazine is part of the question, not a reduction. Without it, a search for a loaded gun could answer with a gun that has no magazine.

## What is not known

That the game adds the weight of the rounds to `W` is not confirmed by the developers. Two community projects do the same: EFTForge ("Assume Full
Magazine") adds round weight times capacity, and the source of SPT Realism reads the total weight of the weapon with its contents. The app's
methodology text says so.

## Where it lives

- Production: `src/solver/loadedGun.ts` and `src/solver/chambers.ts`, called once per request in `src/solver/workerRuntime.ts`;
  `src/solver/domainFields.ts`; the published figures in `src/solver/solver.ts`; the picker in `src/components/common/AmmoPicker.tsx`, and the rule for
  the round when the weapon changes in `src/components/common/roundPicks.ts`.
- Reference: the oracle is unchanged, and the bridge has interpretation 19. `frontend/reference/harness/loadedGun.differential.test.ts` compares
  production with the oracle on worlds whose loaded weights are written out independently, and the summary's figures with the oracle's.
