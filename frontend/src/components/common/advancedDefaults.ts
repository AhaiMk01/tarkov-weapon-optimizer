/**
 * The power-user ("Advanced") menu of the optimize and explore side panels: its defaults and the few pure rules behind it.
 *
 * The menu holds the controls a regular player never needs to touch: the solver precision (Auto / Fast / Precise), "Allow repeated parts" (Fast only,
 * owner decision 2c), the time limit and, on the Optimize tab, Sweet Spot Mode (Tchebycheff). Everything here is a plain default: opening the menu is
 * the only way to see or change them, and the default result view says nothing about them.
 *
 * Pure: type-only imports, no DOM.
 */

import type { PrecisionRequest } from '../../api/client';

/** The time limits a player can pick, in seconds. A browser search always has one (ADR 0004), so there is no "unlimited". */
export const TIME_LIMIT_CHOICES_SEC = [15, 30, 60, 120, 300] as const;
export type TimeLimitSec = (typeof TIME_LIMIT_CHOICES_SEC)[number];

/** What the menu's controls are set to when nobody has touched them. */
export interface AdvancedState {
  solverPrecision: PrecisionRequest;
  /** Fast only: several copies of one part may be installed. Off means one copy of each part. */
  allowRepeatedParts: boolean;
  /** How long one Optimize, Explore (per weapon) or Gunsmith search may run. */
  timeLimitSec: TimeLimitSec;
  /** Optimize tab only. */
  useTchebycheff: boolean;
}

export const ADVANCED_DEFAULTS: Readonly<AdvancedState> = { solverPrecision: 'auto', allowRepeatedParts: false, timeLimitSec: 60, useTchebycheff: false };

/** localStorage key of the repeated-parts choice (the panel settings persist the same way: one key per setting, `'true'` / `'false'`). */
export const ALLOW_REPEATED_PARTS_STORAGE_KEY = 'allowRepeatedParts';

/** The stored choice: anything but the exact string `'true'` is the default (off). */
export const readAllowRepeatedParts = (stored: string | null | undefined): boolean => stored === 'true';

/** localStorage key of the time limit, stored as whole seconds. */
export const TIME_LIMIT_STORAGE_KEY = 'timeLimitSec';

/** The stored limit: anything but one of the offered choices is the default. */
export const readTimeLimitSec = (stored: string | null | undefined): TimeLimitSec =>
  TIME_LIMIT_CHOICES_SEC.find(sec => String(sec) === stored) ?? ADVANCED_DEFAULTS.timeLimitSec;

/**
 * Whether "Allow repeated parts" has anything to act on for this precision: Precise always allows repeats (the control is shown but disabled),
 * Fast uses the option, and Auto may resolve to either, so it stays available.
 */
export const repeatedPartsApply = (precision: PrecisionRequest): boolean => precision !== 'precise';

/** Every control of the menu is at its default (a control the panel does not show, `undefined`, counts as default). */
export function isAdvancedDefault(state: Omit<AdvancedState, 'useTchebycheff'> & { useTchebycheff?: boolean }): boolean {
  return state.solverPrecision === ADVANCED_DEFAULTS.solverPrecision
    && state.allowRepeatedParts === ADVANCED_DEFAULTS.allowRepeatedParts
    && state.timeLimitSec === ADVANCED_DEFAULTS.timeLimitSec
    && (state.useTchebycheff ?? ADVANCED_DEFAULTS.useTchebycheff) === ADVANCED_DEFAULTS.useTchebycheff;
}
