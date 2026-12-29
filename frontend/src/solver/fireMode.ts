export const FIRE_MODES = ['fullauto', 'burst', 'single'] as const;

/** `single` covers semi-auto and manually cycled weapons: tarkov.dev lists both as `single`,
 *  and its other modes (`doublet`, `doubleaction`, `semiauto`) only ever next to it. */
export type FireMode = (typeof FIRE_MODES)[number];

export type FireModeGroup = Exclude<FireMode, 'burst'>;

export function fireModesOf(raw: unknown): FireMode[] {
  const listed = Array.isArray(raw) ? raw.map(mode => String(mode).toLowerCase()) : [];
  const modes = FIRE_MODES.filter(mode => listed.includes(mode));
  return modes.length > 0 ? modes : ['single'];
}

export function fireModeGroupOf(modes: readonly FireMode[]): FireModeGroup {
  return modes.includes('fullauto') ? 'fullauto' : 'single';
}

export function matchesFireMode(modes: readonly FireMode[], wanted: FireMode): boolean {
  return wanted === 'burst' ? modes.includes('burst') : fireModeGroupOf(modes) === wanted;
}
