import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Gun } from '../../src/api/client';
import { groupWeapons, NO_FILTERS } from '../../src/components/common/weaponGroups';
import type { WeaponFilters } from '../../src/components/common/weaponGroups';

const gun = (name: string, caliber: string, fire_modes: Gun['fire_modes'], category: string): Gun => ({ id: name, name, caliber, fire_modes, category, rounds: [] });

const GUNS: Gun[] = [
  gun('SR-25', '762x51', ['single'], 'Marksman rifle'),
  gun('M700', '762x51', ['single'], 'Sniper rifle'),
  gun('SA58', '762x51', ['fullauto', 'single'], 'Assault rifle'),
  gun('M60E6', '762x51', ['fullauto'], 'Machinegun'),
  gun('TX-15 DML', '556x45NATO', ['single'], 'Assault carbine'),
  gun('M16A2', '556x45NATO', ['burst', 'single'], 'Assault rifle'),
  gun('M4A1', '556x45NATO', ['fullauto', 'single'], 'Assault rifle'),
  gun('G36', '556x45NATO', ['fullauto', 'burst', 'single'], 'Assault rifle'),
  gun('MP5', '9x19PARA', ['fullauto', 'burst', 'single'], 'SMG'),
];

const list = (filters: Partial<WeaponFilters>, guns = GUNS) =>
  groupWeapons(guns, { ...NO_FILTERS, ...filters }).map(g => [g.caliber, g.fireMode, g.guns.map(w => w.name)]);

test('with no filter, each caliber splits into full auto and single fire, and the burst-only M16A2 is in the single fire group', () => {
  assert.deepEqual(list({}), [
    ['5.56x45', 'fullauto', ['G36', 'M4A1']],
    ['5.56x45', 'single', ['M16A2', 'TX-15 DML']],
    ['7.62x51', 'fullauto', ['M60E6', 'SA58']],
    ['7.62x51', 'single', ['M700', 'SR-25']],
    ['9x19', 'fullauto', ['MP5']],
  ]);
});

test('Burst fire lists every weapon that has a burst mode, with or without full auto', () => {
  assert.deepEqual(list({ fireMode: 'burst' }), [
    ['5.56x45', 'fullauto', ['G36']],
    ['5.56x45', 'single', ['M16A2']],
    ['9x19', 'fullauto', ['MP5']],
  ]);
  assert.deepEqual(list({ caliber: '7.62x51', fireMode: 'burst' }), []);
});

test('Single fire lists the weapons without full auto, not every rifle that can be switched to single', () => {
  assert.deepEqual(list({ fireMode: 'single' }), [
    ['5.56x45', 'single', ['M16A2', 'TX-15 DML']],
    ['7.62x51', 'single', ['M700', 'SR-25']],
  ]);
});

test('caliber and fire mode combine, and either one works alone', () => {
  assert.deepEqual(list({ caliber: '7.62x51', fireMode: 'fullauto' }), [['7.62x51', 'fullauto', ['M60E6', 'SA58']]]);
  assert.deepEqual(list({ caliber: '7.62x51' }), [['7.62x51', 'fullauto', ['M60E6', 'SA58']], ['7.62x51', 'single', ['M700', 'SR-25']]]);
  assert.deepEqual(list({ fireMode: 'fullauto' }), [
    ['5.56x45', 'fullauto', ['G36', 'M4A1']],
    ['7.62x51', 'fullauto', ['M60E6', 'SA58']],
    ['9x19', 'fullauto', ['MP5']],
  ]);
});

test('the class filter and the search narrow the same list, so the 7.62x51 marksman rifles come without the bolt-actions', () => {
  assert.deepEqual(list({ caliber: '7.62x51', fireMode: 'single', category: 'Marksman rifle' }), [['7.62x51', 'single', ['SR-25']]]);
  assert.deepEqual(list({ fireMode: 'single', search: 'm700' }), [['7.62x51', 'single', ['M700']]]);
});

test('the class filter alone keeps the caliber and fire mode groups', () => {
  assert.deepEqual(list({ category: 'Assault rifle' }), [
    ['5.56x45', 'fullauto', ['G36', 'M4A1']],
    ['5.56x45', 'single', ['M16A2']],
    ['7.62x51', 'fullauto', ['SA58']],
  ]);
});

test('a weapon without a caliber is listed last, still split by fire mode', () => {
  const guns = [gun('Mystery', '', ['single'], 'Handgun'), ...GUNS];
  assert.deepEqual(list({ fireMode: 'single' }, guns).at(-1), ['', 'single', ['Mystery']]);
});
