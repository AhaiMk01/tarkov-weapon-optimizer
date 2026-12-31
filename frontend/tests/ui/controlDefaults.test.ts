// The side panels' small rules: every trader set at once, the Min Magazine Capacity default and its labels, and the one-line summaries on the panel
// headers (src/components/common/{traderLevels,magCapacity,groupedNumber,panelSummary}.ts), read with the real English and Chinese texts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import i18next from 'i18next';
import en from '../../public/locales/en.json' with { type: 'json' };
import zh from '../../public/locales/zh.json' with { type: 'json' };
import { DEFAULT_TRADER_LEVELS } from '../../src/solver/types';
import { commonTraderLevel, withAllTradersAt } from '../../src/components/common/traderLevels';
import { groupedNumber } from '../../src/components/common/groupedNumber';
import { defaultMinMag, labelledCapacities } from '../../src/components/common/magCapacity';
import { advancedSummary, marketSummary, modFilterSummary } from '../../src/components/common/panelSummary';

const i18n = i18next.createInstance();
await i18n.init({ lng: 'en', resources: { en: { translation: en }, zh: { translation: zh } }, interpolation: { escapeValue: false } });
const t = i18n.getFixedT('en');

test('one click sets every trader, a disabled one included, and leaves the old levels alone', () => {
  const mixed = { ...DEFAULT_TRADER_LEVELS, prapor: 1, ref: 0 };
  assert.deepEqual(withAllTradersAt(mixed, 2), { prapor: 2, skier: 2, peacekeeper: 2, mechanic: 2, jaeger: 2, ref: 2 });
  assert.equal(mixed.ref, 0);
});

test('the quick-set row shows a level only when every trader has it', () => {
  assert.equal(commonTraderLevel(DEFAULT_TRADER_LEVELS), 4);
  assert.equal(commonTraderLevel({ ...DEFAULT_TRADER_LEVELS, jaeger: 3 }), null);
});

test('Min Magazine Capacity starts at 30, or at the nearest capacity the weapon has', () => {
  assert.equal(defaultMinMag([10, 20, 30, 40, 60, 100]), 30);
  assert.equal(defaultMinMag([5, 10, 20]), 20);
  assert.equal(defaultMinMag([45, 75, 95]), 45);
  assert.equal(defaultMinMag([20, 40]), 20);
  assert.equal(defaultMinMag([7]), 7);
});

test('a weapon without magazines gets no minimum', () => {
  assert.equal(defaultMinMag([]), 0);
});

test('the budget reads back what it writes in every separator style, and an emptied field is no number', () => {
  for (const language of ['en', 'de', 'fr', 'zh', '']) {
    const { format, parse } = groupedNumber(language);
    assert.equal(parse(format(1234567)), 1234567, language);
  }
  const { format, parse } = groupedNumber('en');
  assert.equal(format(200000), '200,000');
  assert.equal(format(undefined), '');
  for (const text of ['', '₽', 'abc', undefined]) assert.ok(Number.isNaN(parse(text)), String(text));
});

test('the magazine labels never crowd: of 30 and 32 only one is written, and the chosen one always is', () => {
  const m4 = [10, 20, 30, 32, 40, 50, 60, 100];
  assert.deepEqual([...labelledCapacities(m4, 30)].sort((a, b) => a - b), [10, 20, 30, 40, 50, 60, 100]);
  assert.deepEqual([...labelledCapacities(m4, 32)].sort((a, b) => a - b), [10, 20, 32, 50, 60, 100]);
});

test('Market & Trader Access: the flea market, the traders that are off and what was changed, but no loyalty levels', () => {
  const market = { fleaAvailable: true, barterAvailable: false, playerLevel: 60, traderLevels: DEFAULT_TRADER_LEVELS };
  assert.deepEqual(marketSummary(market, t), ['Flea on']);
  assert.deepEqual(
    marketSummary({ fleaAvailable: false, barterAvailable: true, playerLevel: 15, traderLevels: { ...DEFAULT_TRADER_LEVELS, prapor: 2, ref: 0 } }, t),
    ['Traders off: 1', 'Flea off', 'Barter on', 'Player Level: 15'],
  );
  assert.deepEqual(marketSummary({ ...market, traderLevels: withAllTradersAt(DEFAULT_TRADER_LEVELS, 0) }, t), ['Traders off: 6', 'Flea on']);
});

test('Mod Filter: the counts, and nothing for an empty filter', () => {
  assert.deepEqual(modFilterSummary(0, 0, 0, t), []);
  assert.deepEqual(modFilterSummary(0, 1, 0, t), ['1 banned']);
  assert.deepEqual(modFilterSummary(2, 1, 3, t), ['2 locked', '1 banned', '3 owned']);
});

test('Advanced: the precision and the time limit, then the switches that act', () => {
  assert.deepEqual(advancedSummary({ solverPrecision: 'precise', allowRepeatedParts: true, timeLimitSec: 120 }, t), ['Precise', '120s']);
  assert.deepEqual(advancedSummary({ solverPrecision: 'fast', allowRepeatedParts: true, timeLimitSec: 60, useTchebycheff: true }, t),
    ['Fast', '60s', 'Allow repeated parts', 'Sweet Spot Mode (Tchebycheff)']);
});

test('the 33/34/33 preset reads Balanced in Chinese, and no other preset shares its name', () => {
  assert.equal(zh.optimize.preset_balanced, '均衡');
  const presets = Object.entries(zh.optimize).filter(([key]) => key.startsWith('preset_')).map(([, text]) => text);
  assert.equal(new Set(presets).size, presets.length);
});
