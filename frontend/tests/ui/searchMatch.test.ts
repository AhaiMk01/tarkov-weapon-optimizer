// The search of the weapon gallery, the part gallery, the Mod Filter and the Gunsmith task list (src/components/common/searchMatch.ts). The names are
// the live tarkov.dev ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { partMatcher, searchMatcher } from '../../src/components/common/searchMatch';

const GUNS = {
  ak74: ['Kalashnikov AK-74 5.45x39 assault rifle', '5.45x39'],
  ak74m: ['Kalashnikov AK-74M 5.45x39 assault rifle', '5.45x39'],
  ak74n: ['Kalashnikov AK-74N 5.45x39 assault rifle', '5.45x39'],
  aks74n: ['Kalashnikov AKS-74N 5.45x39 assault rifle', '5.45x39'],
  ash12: ['ASh-12 12.7x55 assault rifle', '12.7x55'],
  hk416: ['HK 416A5 5.56x45 assault rifle', '5.56x45'],
  hk417: ['HK 417A2 7.62x51 battle rifle', '7.62x51'],
  m16a1: ['Colt M16A1 5.56x45 assault rifle', '5.56x45'],
  m4a1: ['Colt M4A1 5.56x45 assault rifle', '5.56x45'],
  mk47: ['CMMG Mk47 Mutant 7.62x39 assault rifle', '7.62x39'],
  mp5: ['HK MP5 9x19 submachine gun (Navy 3 Round Burst)', '9x19'],
  scarH: ['FN SCAR-H 7.62x51 assault rifle', '7.62x51'],
  scarL: ['FN SCAR-L 5.56x45 assault rifle', '5.56x45'],
  sr2m: ['SR-2M Veresk 9x21 submachine gun', '9x21'],
  sr25: ["Knight's Armament Company SR-25 7.62x51 marksman rifle", '7.62x51'],
  ump: ['HK UMP .45 ACP submachine gun', '.45 ACP'],
};
const found = (query: string): string[] => {
  const matches = searchMatcher(query);
  return Object.entries(GUNS).filter(([, fields]) => matches(...fields)).map(([id]) => id);
};

test('spaces, hyphens, dots and case do not have to be typed', () => {
  assert.deepEqual(found('ak74'), ['ak74', 'ak74m', 'ak74n']);
  assert.deepEqual(found('ak74n'), ['ak74n']);
  assert.deepEqual(found('hk416'), ['hk416']);
  assert.deepEqual(found('HK-416'), ['hk416']);
  assert.deepEqual(found('sr25'), ['sr25']);
  assert.deepEqual(found('ump45'), ['ump']);
  assert.deepEqual(found('ash12'), ['ash12']);
});

test('every word is looked up on its own, in any order and across the fields', () => {
  assert.deepEqual(found('5.56 m4'), ['m4a1']);
  assert.deepEqual(found('m4 5.56'), ['m4a1']);
  assert.deepEqual(found('rifle 7.62x51 hk'), ['hk417']);
  assert.deepEqual(found('m4 7.62'), []);
});

test('one or two letters or digits have to begin a word or a number', () => {
  assert.deepEqual(found('scar h'), ['scarH']);
  assert.deepEqual(found('scar l'), ['scarL']);
  assert.deepEqual(found('mp 5'), ['mp5']);
});

test('an empty search, or one of punctuation only, keeps everything', () => {
  for (const query of ['', '   ', '-']) assert.equal(found(query).length, Object.keys(GUNS).length, JSON.stringify(query));
});

test('Cyrillic look-alikes in a model name match the Latin letters a player types, and the other way round', () => {
  assert.equal(searchMatcher('ak74n')('Rifle de assalto \u0410\u041a-74N 5.45x39'), true);
  assert.equal(searchMatcher('ak74')('Автомат Калашникова АК-74Н 5.45x39'), true);
  assert.equal(searchMatcher('ак74н')('Автомат Калашникова АК-74Н 5.45x39'), true);
  assert.equal(searchMatcher('ак74')('Kalashnikov AK-74 5.45x39 assault rifle'), true);
});

test('other scripts and accents match, and an absent field is skipped', () => {
  assert.equal(searchMatcher('калашников')('Автомат Калашникова АК-74'), true);
  assert.equal(searchMatcher('步枪 416')('HK 416A5 5.56x45 突击步枪'), true);
  assert.equal(searchMatcher('mjolnir')('Mk-18 Mjölnir'), true);
  assert.equal(searchMatcher('ak')(undefined, 'AK-74'), true);
  assert.equal(searchMatcher('ak')(undefined), false);
});

test('a part is found by its short name, also when the full name does not contain it', () => {
  const sight = { name: 'AR-15 Daniel Defense Fixed Front Sight', short_name: 'DD FFS' };
  assert.equal(partMatcher('DD FFS')(sight), true);
  assert.equal(partMatcher('daniel front')(sight), true);
  assert.equal(partMatcher('DD FFS')({ name: 'AR-15 Daniel Defense Fixed Rear Sight', short_name: 'DD FRS' }), false);
  assert.equal(partMatcher('DD FFS')({ name: sight.name }), false);
});
