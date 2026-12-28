// Which weapon picks survive a data load (src/components/common/weaponPick.ts): the first load picks nothing, so the page opens on the weapon gallery,
// and a language or game mode change keeps every pick the new data still has.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepKnownPicks } from '../../src/components/common/weaponPick';

const GUNS = [{ id: 'toy' }, { id: 'm4a1' }, { id: 'ak74' }];

test('the first load picks no weapon', () => {
  assert.deepEqual(keepKnownPicks({ selectedId: '', exploreIds: [] }, GUNS), { selectedId: '', exploreIds: [] });
});

test('a reload keeps the weapon that was picked', () => {
  assert.deepEqual(keepKnownPicks({ selectedId: 'm4a1', exploreIds: ['m4a1'] }, GUNS), { selectedId: 'm4a1', exploreIds: ['m4a1'] });
});

test('a weapon missing from the new data goes back to no pick, not to another weapon', () => {
  assert.deepEqual(keepKnownPicks({ selectedId: 'gone', exploreIds: ['gone'] }, GUNS), { selectedId: '', exploreIds: [] });
});

test('a comparison keeps its known weapons, and Optimize follows it when its own weapon is missing', () => {
  assert.deepEqual(keepKnownPicks({ selectedId: 'gone', exploreIds: ['gone', 'ak74', 'm4a1'] }, GUNS), { selectedId: 'ak74', exploreIds: ['ak74', 'm4a1'] });
});

test('Explore falls back to the Optimize weapon when none of its own is left', () => {
  assert.deepEqual(keepKnownPicks({ selectedId: 'm4a1', exploreIds: ['gone', 'gone2'] }, GUNS), { selectedId: 'm4a1', exploreIds: ['m4a1'] });
});
