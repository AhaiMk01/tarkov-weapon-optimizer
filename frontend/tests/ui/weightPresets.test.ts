import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesPreset, WEIGHT_PRESETS, weightShares } from '../../src/components/common/weightPresets';

const matching = (ergo: number, recoil: number, price: number) =>
  WEIGHT_PRESETS.filter(p => matchesPreset({ ergo, recoil, price }, p.weights)).map(p => p.label.replace('optimize.preset_', ''));

test('the seven presets keep their weights, and each one matches only itself', () => {
  const sent = Object.fromEntries(WEIGHT_PRESETS.map(p => [p.label.replace('optimize.preset_', ''), Object.values(p.weights)]));
  assert.deepEqual(sent, {
    recoil: [0, 99, 1], ergo: [99, 0, 1], balanced: [33, 34, 33], price: [0, 0, 100],
    performance: [48, 48, 2], recoil_focus: [23, 75, 2], ergo_focus: [75, 23, 2],
  });
  for (const [name, [ergo, recoil, price]] of Object.entries(sent)) assert.deepEqual(matching(ergo, recoil, price), [name]);
});

test('weights that show the same percentages match a preset, others do not', () => {
  assert.deepEqual(matching(0, 40, 0), ['recoil']);
  assert.deepEqual(matching(49, 49, 2), ['performance']);
  assert.deepEqual(matching(34, 33, 33), []);
  assert.deepEqual(matching(0, 0, 0), []);
});

test('price never shows less than 1%, and ergonomics and recoil can show 0%', () => {
  assert.deepEqual(weightShares({ ergo: 100, recoil: 100, price: 1 }), { ergo: 50, recoil: 49, price: 1 });
  assert.deepEqual(weightShares({ ergo: 0.505, recoil: 0.495, price: 0 }), { ergo: 50, recoil: 49, price: 1 }, 'both halves round up to 101');
  assert.deepEqual(weightShares({ ergo: 0, recoil: 1, price: 0 }), { ergo: 0, recoil: 99, price: 1 });
  assert.deepEqual(weightShares({ ergo: 1, recoil: 0, price: 0 }), { ergo: 99, recoil: 0, price: 1 });
  assert.deepEqual(weightShares({ ergo: 0, recoil: 0, price: 1 }), { ergo: 0, recoil: 0, price: 100 });
});

test('percentages are whole and add up to 100', () => {
  assert.deepEqual(weightShares({ ergo: 48, recoil: 48, price: 2 }), { ergo: 49, recoil: 49, price: 2 });
  assert.deepEqual(weightShares({ ergo: 100, recoil: 100, price: 100 }), { ergo: 33, recoil: 33, price: 34 });
  assert.deepEqual(weightShares({ ergo: 0, recoil: 0, price: 0 }), { ergo: 33, recoil: 34, price: 33 });
});
