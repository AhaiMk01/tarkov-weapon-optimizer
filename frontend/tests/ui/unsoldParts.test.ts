import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unsoldPartIds } from '../../src/components/common/unsoldParts';
import type { MarketSettings } from '../../src/components/common/unsoldParts';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { solveFast } from '../../src/solver/physical/solveFast';
import { fixedGuard } from '../../src/solver/runtimeGuard';
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import type { ModStats, OfferInfo } from '../../src/solver/types';
import { barter, flea, gunWith, lookupOf, modWith, slot, trader, WEAPON } from '../physical/lpFixtures';

const OFFERS: Record<string, OfferInfo[]> = {
  none: [], ll2: [trader('prapor', 2, 500)], flea25: [flea(500)], barter: [barter('skier', 1, 500)], dogtags: [barter('skier', 1, 500, true)],
};
const lookup = lookupOf(
  gunWith(WEAPON, { slots: [slot('optic', Object.keys(OFFERS))] }),
  ...Object.entries(OFFERS).map(([id, offers]) => [id, modWith(id, { offers, fleaMinLevel: 25 })] as [string, ReturnType<typeof modWith>]),
);
const PARTS = Object.keys(OFFERS).map(id => {
  const { offers, min_level_flea } = lookup[id].stats as ModStats;
  return { id, offers, min_level_flea };
});
const OPEN: MarketSettings = { traderLevels: DEFAULT_TRADER_LEVELS, playerLevel: 60, fleaAvailable: true, barterAvailable: true, barterExcludeDogtags: false };

test('a part is not for sale when no trader, barter or flea offer fits the settings', async () => {
  const cases: [Partial<MarketSettings>, string[]][] = [
    [{}, ['none']],
    [{ traderLevels: { ...DEFAULT_TRADER_LEVELS, prapor: 1 } }, ['none', 'll2']],
    [{ traderLevels: { ...DEFAULT_TRADER_LEVELS, skier: 0 } }, ['none', 'barter', 'dogtags']],
    [{ fleaAvailable: false }, ['none', 'flea25']],
    [{ playerLevel: 24 }, ['none', 'flea25']],
    [{ barterAvailable: false }, ['none', 'barter', 'dogtags']],
    [{ barterExcludeDogtags: true }, ['none', 'dogtags']],
  ];
  for (const [change, unsold] of cases) {
    const settings = { ...OPEN, ...change };
    assert.deepEqual([...unsoldPartIds(PARTS, settings)], unsold, JSON.stringify(change));
    for (const { id } of PARTS) {
      const params = { weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup), includeItems: [id], ...settings, traderLevels: { ...settings.traderLevels } };
      const { kind } = await solveFast({ params, guard: fixedGuard(performance.now() + 60_000) });
      assert.equal(kind === 'build', !unsold.includes(id), `${id} ${JSON.stringify(change)}`);
    }
  }
});
