// The weapon gallery's list (src/components/common/weaponGroups.ts): caliber and fire mode narrow it independently, and a caliber group holds one fire
// mode, so "Select all" in Explore takes the full-auto 7.62x51 rifles without the bolt-actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Gun } from '../../src/api/client';
import { groupWeapons, NO_FILTERS } from '../../src/components/common/weaponGroups';
import type { WeaponFilters } from '../../src/components/common/weaponGroups';

const gun = (name: string, caliber: string, fire_mode: Gun['fire_mode'], category: string): Gun => ({ id: name, name, caliber, fire_mode, category });

const GUNS: Gun[] = [
  gun('SR-25', '762x51', 'single', 'Marksman rifle'),
  gun('M700', '762x51', 'single', 'Sniper rifle'),
  gun('SA58', '762x51', 'fullauto', 'Assault rifle'),
  gun('M60E6', '762x51', 'fullauto', 'Machinegun'),
  gun('TX-15 DML', '556x45NATO', 'single', 'Assault carbine'),
  gun('M16A2', '556x45NATO', 'burst', 'Assault rifle'),
  gun('M4A1', '556x45NATO', 'fullauto', 'Assault rifle'),
];

const list = (filters: Partial<WeaponFilters>, guns = GUNS) =>
  groupWeapons(guns, { ...NO_FILTERS, ...filters }).map(g => [g.caliber, g.fireMode, g.guns.map(w => w.name)]);

test('with no filter, each caliber is split by fire mode: full auto, then burst, then single fire', () => {
  assert.deepEqual(list({}), [
    ['5.56x45', 'fullauto', ['M4A1']],
    ['5.56x45', 'burst', ['M16A2']],
    ['5.56x45', 'single', ['TX-15 DML']],
    ['7.62x51', 'fullauto', ['M60E6', 'SA58']],
    ['7.62x51', 'single', ['M700', 'SR-25']],
  ]);
});

test('caliber and fire mode combine, and either one works alone', () => {
  assert.deepEqual(list({ caliber: '7.62x51', fireMode: 'fullauto' }), [['7.62x51', 'fullauto', ['M60E6', 'SA58']]]);
  assert.deepEqual(list({ caliber: '7.62x51' }), [['7.62x51', 'fullauto', ['M60E6', 'SA58']], ['7.62x51', 'single', ['M700', 'SR-25']]]);
  assert.deepEqual(list({ fireMode: 'fullauto' }), [['5.56x45', 'fullauto', ['M4A1']], ['7.62x51', 'fullauto', ['M60E6', 'SA58']]]);
  assert.deepEqual(list({ caliber: '7.62x51', fireMode: 'burst' }), []);
});

test('the class filter and the search narrow the same list, so the 7.62x51 marksman rifles come without the bolt-actions', () => {
  assert.deepEqual(list({ caliber: '7.62x51', fireMode: 'single', category: 'Marksman rifle' }), [['7.62x51', 'single', ['SR-25']]]);
  assert.deepEqual(list({ fireMode: 'single', search: 'm700' }), [['7.62x51', 'single', ['M700']]]);
});

test('the class filter alone keeps the caliber and fire mode groups', () => {
  assert.deepEqual(list({ category: 'Assault rifle' }), [
    ['5.56x45', 'fullauto', ['M4A1']],
    ['5.56x45', 'burst', ['M16A2']],
    ['7.62x51', 'fullauto', ['SA58']],
  ]);
});

test('a weapon without a caliber is listed last, still split by fire mode', () => {
  const guns = [gun('Mystery', '', 'single', 'Handgun'), ...GUNS];
  assert.deepEqual(list({ fireMode: 'single' }, guns).at(-1), ['', 'single', ['Mystery']]);
});
