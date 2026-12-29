export const FIRE_MODES = ['fullauto', 'burst', 'single'] as const;

/** The fastest way a weapon fires. `single` covers semi-auto and manually cycled weapons: tarkov.dev lists both as `single`,
 *  and its other modes (`doublet`, `doubleaction`, `semiauto`) only ever next to it. */
export type FireMode = (typeof FIRE_MODES)[number];

export function fireModeOf(raw: unknown): FireMode {
  const modes = Array.isArray(raw) ? raw.map(mode => String(mode).toLowerCase()) : [];
  return FIRE_MODES.find(mode => modes.includes(mode)) ?? 'single';
}
