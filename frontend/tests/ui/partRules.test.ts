// The required and banned parts that Optimize and Explore share (src/components/common/partRules.ts): each tab asks about, shows and edits only the
// rules its own weapons can take.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editRules, hasRules, NO_RULES, rulesThatApply } from '../../src/components/common/partRules';
import type { KnownParts, PartRules } from '../../src/components/common/partRules';
import { DEFAULT_SETUP, readSetup } from '../../src/components/common/storedSetup';

const known = (modIds: string[], categoryIds: string[]): KnownParts => ({ modIds: new Set(modIds), categoryIds: new Set(categoryIds) });
const M4A1 = known(['m4-upper', 'red-dot'], ['handguard', 'sight']);
const MP5 = known(['mp5-upper', 'red-dot'], ['sight']);
const M4A1_AND_AK = known(['m4-upper', 'ak-cover', 'red-dot'], ['handguard', 'dust-cover', 'sight']);
const RULES: PartRules = { includedModIds: ['m4-upper'], excludedModIds: ['ak-cover', 'red-dot'], includedCategories: ['handguard'], excludedCategories: ['sight'] };

test('a part locked for a compared weapon is not asked of a third weapon, while the comparison keeps it', () => {
  assert.deepEqual(rulesThatApply(RULES, MP5), { includedModIds: [], excludedModIds: ['red-dot'], includedCategories: [], excludedCategories: ['sight'] });
  assert.deepEqual(rulesThatApply(RULES, M4A1_AND_AK), RULES);
  assert.deepEqual(rulesThatApply(RULES, M4A1), { ...RULES, excludedModIds: ['red-dot'] });
});

test('a reload with the lock still stored asks the third weapon the same', () => {
  const stored = JSON.stringify({ ...DEFAULT_SETUP, weaponId: 'mp5', exploreIds: ['m4a1', 'ak74n'], filterScope: 'm4a1|regular', ...RULES });
  assert.deepEqual(rulesThatApply(readSetup(stored), MP5), rulesThatApply(RULES, MP5));
});

test('nothing is dropped before the parts of the weapon are loaded', () => {
  assert.deepEqual(rulesThatApply(RULES, null), RULES);
});

test('an edit in one tab keeps the rules only the other tab shows', () => {
  const shown = rulesThatApply(RULES, MP5);
  assert.deepEqual(editRules(RULES, shown, { includedModIds: ['mp5-upper'] }), { ...RULES, includedModIds: ['m4-upper', 'mp5-upper'] });
  assert.deepEqual(editRules(RULES, shown, { includedModIds: [], excludedModIds: [] }), { ...RULES, excludedModIds: ['ak-cover'] });
  assert.deepEqual(editRules(RULES, RULES, NO_RULES), NO_RULES);
});

test('one rule of any kind counts', () => {
  assert.equal(hasRules(NO_RULES), false);
  for (const kind of Object.keys(NO_RULES)) assert.equal(hasRules({ ...NO_RULES, [kind]: ['x'] }), true, kind);
});
