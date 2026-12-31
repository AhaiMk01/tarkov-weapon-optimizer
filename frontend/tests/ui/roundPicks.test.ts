// The rounds in use (src/components/common/roundPicks.ts): what stays, what changes and what the player is told when the weapons change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carryToOptimize, changeWeapons, clearRound, comparesLoaded, countedRounds, leftOutOf, loadOf, NO_AMMO, pickRound, roundGroupsOf, unloadable } from '../../src/components/common/roundPicks';
import type { AmmoState, AmmoTab, WeaponsByTab } from '../../src/components/common/roundPicks';
import type { GunRound } from '../../src/solver/types';

const round = (id: string, caliber: string, grams: number): GunRound => ({ id, name: id, short_name: id, weight: grams / 1000, caliber, chambered: 1, magazines: { mag: 30 } });
const gun = (id: string, ...rounds: GunRound[]) => ({ id, name: id.toUpperCase(), rounds });

const [PSTM, BZHT, PSO, RG] = [round('pstm', '9x18', 9.5), round('bzht', '9x18', 9.8), round('pso', '9x18', 10), round('rg', '9x18', 8)];
const [PS, T7N39] = [round('ps', '545', 10.8), round('7n39', '545', 12.1)];
const GUNS = [gun('pm', PSTM, BZHT, PSO, RG), gun('kedr', PSO, RG, BZHT), gun('kedrb', PSO, RG), gun('ak', PS, T7N39), gun('flare')];

const NO_WEAPONS: WeaponsByTab = { optimize: [], explore: [], gunsmith: [] };

class Player {
  ammo: AmmoState = NO_AMMO;
  weapons: string[];
  tab: AmmoTab;
  constructor(tab: AmmoTab, ...weapons: string[]) { this.tab = tab; this.weapons = weapons; }
  change(...weapons: string[]) { this.ammo = changeWeapons(this.ammo, this.tab, GUNS, this.weapons, weapons); this.weapons = weapons; return this.uses(); }
  pick(caliber: string, id: string) { this.ammo = pickRound(this.ammo, this.tab, caliber, id, GUNS, { ...NO_WEAPONS, [this.tab]: this.weapons }); return this.uses(); }
  clear() { this.ammo = clearRound(this.ammo); return this.uses(); }
  groups() { return roundGroupsOf(GUNS, this.weapons, this.ammo, this.tab); }
  uses() { return this.groups().map(g => (g.picked === null ? null : g.picked.id + (g.switched ? ' (switched)' : ''))); }
}

test('nothing is picked until the player has picked a round once', () => {
  const player = new Player('optimize', 'pm');
  assert.deepEqual([player.uses(), player.change('ak'), player.change('pm')], [[null], [null], [null]]);
});

test('PM with PstM to a Kedr: PstM does not fit, so the heaviest round that does is used, and it is marked', () => {
  const player = new Player('optimize', 'pm');
  assert.deepEqual(player.pick('9x18', 'pstm'), ['pstm']);
  assert.deepEqual(player.change('kedr'), ['pso (switched)']);
  assert.equal(player.ammo.picks['9x18'], 'pstm', 'the pick is remembered');
  assert.deepEqual(player.pick('9x18', 'pso'), ['pso'], 'picking the same round makes it the player\'s own');
});

test('PM with PstM, Kedr, straight back to PM: the player\'s own pick returns, and the return is announced', () => {
  const player = new Player('optimize', 'pm');
  player.pick('9x18', 'pstm');
  assert.deepEqual([player.change('kedr'), player.change('pm')], [['pso (switched)'], ['pstm (switched)']]);
});

test('the round in use stays while the player\'s own pick does not fit, before the heaviest, and an unchanged round is not announced', () => {
  const player = new Player('optimize', 'pm');
  player.pick('9x18', 'rg');
  assert.deepEqual(player.change('kedr'), ['rg']);
  player.pick('9x18', 'bzht');
  assert.deepEqual(player.change('kedrb'), ['pso (switched)']);
  assert.deepEqual(player.change('kedr'), ['bzht (switched)']);

  const light = [gun('one', PSTM, RG), gun('two', RG, BZHT), gun('three', RG, PSO)];
  let ammo = pickRound(NO_AMMO, 'optimize', '9x18', 'pstm', light, { ...NO_WEAPONS, optimize: ['one'] });
  ammo = { ...ammo, autos: { ...ammo.autos, optimize: { '9x18': 'rg' } } };
  ammo = changeWeapons(ammo, 'optimize', light, ['two'], ['three']);
  const [group] = roundGroupsOf(light, ['three'], ammo, 'optimize');
  assert.deepEqual([group.picked?.id, group.switched], ['rg', false], 'the heavier pso fits too');
});

test('another calibre and back: the heaviest there, and the player\'s own pick on return', () => {
  const player = new Player('optimize', 'pm');
  player.pick('9x18', 'pstm');
  assert.deepEqual(player.change('ak'), ['7n39 (switched)']);
  assert.deepEqual(player.change('pm'), ['pstm (switched)']);
  player.change('ak');
  player.pick('545', 'ps');
  player.change('pm');
  assert.deepEqual(player.change('ak'), ['ps (switched)'], 'the last pick for that calibre comes before the heaviest');
});

test('a cleared round stays cleared on every weapon until the player picks again', () => {
  const player = new Player('optimize', 'pm');
  player.pick('9x18', 'pstm');
  assert.deepEqual([player.clear(), player.change('kedr'), player.change('ak'), player.change('pm')], [[null], [null], [null], [null]]);
  player.pick('9x18', 'rg');
  assert.deepEqual(player.change('ak'), ['7n39 (switched)']);
});

test('a weapon with nothing to load has no picker, and the pick is back on the next one', () => {
  const player = new Player('optimize', 'pm');
  player.pick('9x18', 'pstm');
  assert.deepEqual(player.change('flare'), []);
  assert.deepEqual(player.change('pm'), ['pstm (switched)']);
});

test('the heaviest is chosen by weight, and equal weights by a fixed order', () => {
  const twins = [round('b', 'x', 12), round('a', 'x', 12), round('c', 'x', 11)];
  for (const rounds of [twins, twins.toReversed()]) {
    assert.equal(roundGroupsOf([gun('g', ...rounds)], ['g'], { ...NO_AMMO, on: true }, 'optimize')[0].picked?.id, 'a');
  }
});

test('Explore gives an added weapon of a new calibre a round, and one calibre one round that all its weapons fire', () => {
  const player = new Player('explore', 'pm');
  player.pick('9x18', 'pstm');
  assert.deepEqual(player.change('pm', 'ak'), ['pstm', '7n39 (switched)']);
  assert.deepEqual(player.change('pm', 'ak', 'kedr'), ['pso (switched)', '7n39'], 'only the round that changed is announced');
  assert.deepEqual(player.groups().map(g => [g.gunIds, g.rounds.map(r => r.id)]), [[['pm', 'kedr'], ['bzht', 'pso', 'rg']], [['ak'], ['ps', '7n39']]]);
  assert.deepEqual([...countedRounds(player.groups(), true)], [['pm', 'pso'], ['kedr', 'pso'], ['ak', '7n39']]);
  assert.equal(countedRounds(player.groups(), false).size, 0);
});

test('a comparison counts rounds for every calibre or for none', () => {
  const player = new Player('explore', 'pm', 'ak');
  assert.equal(countedRounds(player.groups(), true).size, 0);
});

test('a comparison never mixes loaded and unloaded weapons: one with nothing to load is left out while rounds are counted, and the others stay', () => {
  const player = new Player('explore', 'pm', 'flare', 'ak');
  player.pick('9x18', 'pstm');
  const compared = (on: boolean) => {
    const counted = countedRounds(player.groups(), on);
    const leftOut = leftOutOf(GUNS, player.weapons, comparesLoaded(player.groups(), on)).map(g => g.id);
    return { drawn: player.weapons.filter(id => !leftOut.includes(id)).map(id => [id, counted.get(id) ?? null]), leftOut };
  };
  assert.deepEqual(compared(true), { drawn: [['pm', 'pstm'], ['ak', '7n39']], leftOut: ['flare'] });
  assert.deepEqual(compared(false), { drawn: [['pm', null], ['flare', null], ['ak', null]], leftOut: [] });
  assert.deepEqual(unloadable(GUNS, player.weapons).map(g => g.name), ['FLARE']);
  player.change('flare');
  assert.deepEqual(compared(true), { drawn: [], leftOut: ['flare'] }, 'with nothing that can be loaded, nothing is drawn');
  assert.deepEqual(compared(false), { drawn: [['flare', null]], leftOut: [] });
});

test('a switch in one tab leaves the round of the others alone', () => {
  let ammo = pickRound(NO_AMMO, 'optimize', '9x18', 'pstm', GUNS, { ...NO_WEAPONS, optimize: ['pm'] });
  ammo = changeWeapons(ammo, 'gunsmith', GUNS, [], ['kedr']);
  assert.deepEqual([roundGroupsOf(GUNS, ['kedr'], ammo, 'gunsmith')[0].picked?.id, roundGroupsOf(GUNS, ['pm'], ammo, 'optimize')[0].picked?.id], ['pso', 'pstm']);
});

test('a pick in one tab is used in the others where it fits and announced there; where it does not fit, the round stays', () => {
  const weapons: WeaponsByTab = { optimize: ['pm'], explore: ['pm', 'ak'], gunsmith: ['kedr'] };
  const shown = (ammo: AmmoState) => (['optimize', 'explore', 'gunsmith'] as const).map(tab => roundGroupsOf(GUNS, weapons[tab], ammo, tab).map(g => `${g.picked?.id}${g.switched ? ' (switched)' : ''}`));
  const first = pickRound(NO_AMMO, 'optimize', '9x18', 'rg', GUNS, weapons);
  assert.deepEqual(shown(first), [['rg'], ['rg (switched)', '7n39 (switched)'], ['rg (switched)']]);
  const second = pickRound(first, 'explore', '9x18', 'pstm', GUNS, weapons);
  assert.deepEqual(shown(second), [['pstm (switched)'], ['pstm', '7n39 (switched)'], ['rg (switched)']]);
});

test('an Explore build opened in Optimize brings the round it was made with', () => {
  let ammo = pickRound(NO_AMMO, 'optimize', '9x18', 'pstm', GUNS, { ...NO_WEAPONS, optimize: ['pm'] });
  ammo = changeWeapons(ammo, 'explore', GUNS, [], ['pm', 'kedr']);
  const inOptimize = () => { const [g] = roundGroupsOf(GUNS, ['pm'], ammo, 'optimize'); return [g.picked?.id, g.switched]; };
  assert.deepEqual(inOptimize(), ['pstm', false]);
  ammo = carryToOptimize(ammo, roundGroupsOf(GUNS, ['pm', 'kedr'], ammo, 'explore'), 'pm', roundGroupsOf(GUNS, ['pm'], ammo, 'optimize'));
  assert.deepEqual(inOptimize(), ['pso', true]);
});

test('each weapon of a calibre shows its own magazines and chamber', () => {
  const [big, small] = [{ ...PSO, magazines: { m64: 64 }, chambered: 0 }, { ...PSO, magazines: { m20: 20 } }];
  const guns = [gun('klin', big), gun('odd', small), gun('flare')];
  const groups = roundGroupsOf(guns, ['klin', 'odd', 'flare'], pickRound(NO_AMMO, 'explore', '9x18', 'pso', guns, NO_WEAPONS), 'explore');
  assert.deepEqual([loadOf(guns, groups, 'klin'), loadOf(guns, groups, 'odd'), loadOf(guns, groups, 'flare')], [{ round: big }, { round: small }, undefined]);
  assert.equal(loadOf(guns, roundGroupsOf(guns, ['klin'], NO_AMMO, 'explore'), 'klin')?.round, null);
});
