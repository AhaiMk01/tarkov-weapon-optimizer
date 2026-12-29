import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weaponShortLabel } from '../../src/components/common/weaponShortLabel';

const NAMES: [full: string, short: string][] = [
  ['HK MP5 9x19 submachine gun (Navy 3 Round Burst)', 'HK MP5'],
  ['Colt M4A1 5.56x45 assault rifle', 'Colt M4A1'],
  ['Kalashnikov AK-105 5.45x39 assault rifle', 'AK-105'],
  ['Kalashnikov PKM 7.62x54R machine gun', 'PKM'],
  ['Remington Model 700 7.62x51 bolt-action sniper rifle', 'Model 700'],
  ['TDI KRISS Vector Gen.2 .45 ACP submachine gun', 'Vector Gen.2'],
  ['Штурмовая винтовка HK 416A5 5.56x45', 'HK 416A5'],
  ['Помповое ружье MP-133 12к', 'MP-133'],
  ['马卡洛夫9x18PM 手枪', '马卡洛夫'],
  ['MP-133 12 铅径泵动式霰弹枪', 'MP-133'],
  ['20x1mm toy gun', '20x1mm toy gun'],
];

for (const [full, short] of NAMES) test(`${full} is ${short}`, () => assert.equal(weaponShortLabel(full), short));
