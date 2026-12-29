// Assembly tree projection for the build manifest (src/components/common/manifestTree.ts):
// parent-before-child hierarchy from `slot_pairs`, preservation of preset-supplied parents so child chains never break,
// repeated templates kept as separate occurrences by `instanceId`, and graceful fallback when `slot_pairs` is empty or cyclic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ItemDetail } from '../../src/api/client';
import { buildManifestTree, collectExpandableKeys, toggleCollapsed } from '../../src/components/common/manifestTree';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { solve } from '../../src/solver/solver';
import type { ItemLookup, SolveParams } from '../../src/solver/types';
import { gun, lookupOf, mod, slot, trader, WEAPON } from '../physical/lpFixtures';

const paramsOf = (lookup: ItemLookup, extra: Partial<SolveParams> = {}): SolveParams => ({
  weaponId: WEAPON, itemLookup: lookup, compatibilityMap: buildCompatibilityMap(WEAPON, lookup),
  ergoWeight: 1, recoilWeight: 0, priceWeight: 0, fleaAvailable: true, preciseMode: true, ...extra,
});

test('builds a multi-level assembly tree from a real solve and keeps preset parents connected to bought children', async () => {
  // Weapon -> upper (from preset) -> barrel (bought) -> muzzle (bought)
  //        -> grip (bought)
  const lookup = lookupOf(
    gun(WEAPON, {
      slots: [slot('s_upper', ['upper']), slot('s_grip', ['grip'])],
      presets: [{ id: 'pre', items: [{ itemId: 'upper', count: 1 }], offers: [trader('prapor', 1, 1000)] }],
      offers: [trader('prapor', 1, 5000)],
    }),
    ['upper', mod('upper', { ergo: 2, slots: [slot('s_barrel', ['barrel'])], offers: [trader('prapor', 1, 500)] })],
    ['barrel', mod('barrel', { ergo: 3, slots: [slot('s_muzzle', ['muzzle'])], offers: [trader('mechanic', 1, 400)] })],
    ['muzzle', mod('muzzle', { ergo: 4, offers: [trader('skier', 1, 200)] })],
    ['grip', mod('grip', { ergo: 5, offers: [trader('peacekeeper', 1, 150)] })],
  );

  const response = await solve(paramsOf(lookup, { priceWeight: 0.01 }));
  assert.equal(response.status, 'optimal', response.reason ?? `status is ${String(response.status)}`);

  const root = buildManifestTree(response);
  assert.equal(root.base?.id, 'pre', 'the preset the build starts from is the root');
  assert.equal(root.descendantCount, 4, 'the root counts every installed part');
  const tree = root.children;
  assert.equal(tree.length, 2, 'upper and grip are direct children of the weapon receiver');

  const upper = tree.find(n => n.item.id === 'upper');
  const grip = tree.find(n => n.item.id === 'grip');
  assert.ok(upper, 'upper is mounted on the weapon');
  assert.ok(grip, 'grip is mounted on the weapon');
  assert.equal(upper.depth, 1);
  assert.equal(upper.fromPreset, true, 'preset-supplied parent stays in the tree with fromPreset flag');
  assert.equal(upper.descendantCount, 2, 'barrel + muzzle under upper');
  assert.equal(upper.children.length, 1);

  const barrel = upper.children[0];
  assert.equal(barrel.item.id, 'barrel');
  assert.equal(barrel.depth, 2);
  assert.equal(barrel.fromPreset, false);
  assert.equal(barrel.descendantCount, 1);
  assert.equal(barrel.children.length, 1);

  const muzzle = barrel.children[0];
  assert.equal(muzzle.item.id, 'muzzle');
  assert.equal(muzzle.depth, 3);
  assert.equal(muzzle.fromPreset, false);
  assert.equal(muzzle.descendantCount, 0);
  assert.equal(muzzle.children.length, 0);

  assert.equal(grip.depth, 1);
  assert.equal(grip.fromPreset, false);
  assert.equal(grip.children.length, 0);
  assert.equal(grip.descendantCount, 0);

  assert.deepEqual(collectExpandableKeys(tree), [upper.instanceId, barrel.instanceId]);
});

test('keeps repeated templates as separate branches keyed by instanceId', async () => {
  // Handguard -> two identical rail slots -> each rail holds a different accessory
  const lookup = lookupOf(
    gun(WEAPON, { slots: [slot('s_hg', ['hg'])], offers: [trader('prapor', 1, 5000)] }),
    ['hg', mod('hg', { ergo: 2, slots: [slot('s_rail_l', ['rail']), slot('s_rail_r', ['rail'])], offers: [trader('prapor', 1, 300)] })],
    ['rail', mod('rail', { ergo: 1, slots: [slot('s_tac', ['tac'])], offers: [trader('mechanic', 1, 100)] })],
    ['tac', mod('tac', { ergo: 3, offers: [trader('skier', 1, 150)] })],
  );

  const response = await solve(paramsOf(lookup));
  assert.equal(response.status, 'optimal', response.reason ?? `status is ${String(response.status)}`);

  const tree = buildManifestTree(response).children;
  assert.equal(tree.length, 1);
  const hg = tree[0];
  assert.equal(hg.children.length, 2, 'two separate rail instances');
  assert.notEqual(hg.children[0].instanceId, hg.children[1].instanceId);
  assert.equal(hg.children[0].children.length, 1);
  assert.equal(hg.children[1].children.length, 1);
  assert.notEqual(hg.children[0].children[0].instanceId, hg.children[1].children[0].instanceId);
  assert.equal(hg.descendantCount, 4);
});

test('orders multi-part branches before standalone leaves at every level while keeping native order on ties', async () => {
  // Native slot order puts standalone grip first, then small stock branch (1 child), then large upper branch (2 descendants), then mag leaf.
  const lookup = lookupOf(
    gun(WEAPON, {
      slots: [slot('s_grip', ['grip']), slot('s_tube', ['tube']), slot('s_upper', ['upper']), slot('s_mag', ['mag'])],
      offers: [trader('prapor', 1, 5000)],
    }),
    ['grip', mod('grip', { ergo: 2, offers: [trader('prapor', 1, 100)] })],
    ['tube', mod('tube', { ergo: 1, slots: [slot('s_stock', ['stock'])], offers: [trader('prapor', 1, 100)] })],
    ['stock', mod('stock', { ergo: 3, offers: [trader('prapor', 1, 100)] })],
    ['upper', mod('upper', { ergo: 2, slots: [slot('s_sight', ['sight']), slot('s_barrel', ['barrel'])], offers: [trader('prapor', 1, 200)] })],
    ['sight', mod('sight', { ergo: 1, offers: [trader('skier', 1, 100)] })],
    ['barrel', mod('barrel', { ergo: 2, slots: [slot('s_muzzle', ['muzzle'])], offers: [trader('mechanic', 1, 200)] })],
    ['muzzle', mod('muzzle', { ergo: 2, offers: [trader('mechanic', 1, 100)] })],
    ['mag', mod('mag', { ergo: 1, offers: [trader('prapor', 1, 100)] })],
  );

  const response = await solve(paramsOf(lookup));
  assert.equal(response.status, 'optimal', response.reason ?? `status is ${String(response.status)}`);

  const tree = buildManifestTree(response).children;
  // Root order: upper (3 descendants) -> tube (1 descendant) -> grip (0) -> mag (0)
  assert.deepEqual(tree.map(n => n.item.id), ['upper', 'tube', 'grip', 'mag']);
  // Inside upper: barrel (1 descendant) comes before standalone sight (0)
  assert.deepEqual(tree[0].children.map(n => n.item.id), ['barrel', 'sight']);
});

test('falls back cleanly without losing items when slot_pairs is empty or cyclic', () => {
  const mkItem = (id: string): ItemDetail => ({
    id,
    instanceId: `inst_${id}`,
    name: id,
    price: 100,
    ergonomics: 1,
    recoil_modifier: 0,
  });

  // Empty slot_pairs: every item appears as a leaf on the weapon
  const flatTree = buildManifestTree({
    selected_items: [mkItem('a'), mkItem('b')],
    slot_pairs: [],
  }).children;
  assert.deepEqual(flatTree.map(n => n.instanceId), ['inst_a', 'inst_b']);
  assert.deepEqual(collectExpandableKeys(flatTree), []);

  // Cyclic slot_pairs: no infinite loop, all items still represented
  const cyclicTree = buildManifestTree({
    selected_items: [mkItem('a'), mkItem('b')],
    slot_pairs: [
      { parentInstanceId: 'inst_b', slotId: 's1', childInstanceId: 'inst_a', itemId: 'a' },
      { parentInstanceId: 'inst_a', slotId: 's2', childInstanceId: 'inst_b', itemId: 'b' },
    ],
  }).children;
  const visitedIds: string[] = [];
  const collect = (nodes: typeof cyclicTree) => {
    for (const n of nodes) {
      visitedIds.push(n.instanceId);
      collect(n.children);
    }
  };
  collect(cyclicTree);
  assert.deepEqual(visitedIds.sort(), ['inst_a', 'inst_b']);
});

test('orders branches before leaves below a part that has only one child', () => {
  const mkItem = (id: string): ItemDetail => ({ id, instanceId: `inst_${id}`, name: id, price: 100, ergonomics: 1, recoil_modifier: 0 });
  const pair = (parent: string, child: string) => ({ parentInstanceId: parent, childInstanceId: `inst_${child}`, slotId: `s_${child}`, itemId: child });
  // receiver -> handguard -> mount -> [light, rail -> grip]: the mount sits under a single-child handguard.
  const tree = buildManifestTree({
    selected_items: ['handguard', 'mount', 'light', 'rail', 'grip'].map(mkItem),
    slot_pairs: [pair('receiver', 'handguard'), pair('inst_handguard', 'mount'), pair('inst_mount', 'light'), pair('inst_mount', 'rail'), pair('inst_rail', 'grip')],
  }).children;
  const mount = tree[0].children[0];
  assert.equal(mount.item.id, 'mount');
  assert.deepEqual(mount.children.map(n => n.item.id), ['rail', 'light']);
});

test('a build with no parts is still the weapon, with nothing under it', () => {
  const root = buildManifestTree({ selected_items: [], slot_pairs: [] });
  assert.deepEqual(root.children, []);
  assert.equal(root.descendantCount, 0);
});

test('toggling a branch twice puts it back, and the other branches stay as they were', () => {
  const start: ReadonlySet<string> = new Set(['rail']);
  const closed = toggleCollapsed(start, 'handguard');
  assert.deepEqual([...closed].sort(), ['handguard', 'rail']);
  assert.deepEqual([...toggleCollapsed(closed, 'handguard')], ['rail']);
  assert.deepEqual([...start], ['rail']);
});
