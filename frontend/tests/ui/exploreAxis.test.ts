import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ergoAxisOf } from '../../src/components/explore/exploreAxis';

test('a curve that reaches 100 ends at 100', () => {
  assert.deepEqual(ergoAxisOf([72, 88, 100]), { domain: [70, 100], ticks: [70, 75, 80, 85, 90, 95, 100] });
  assert.deepEqual(ergoAxisOf([97.6, 99.8]).domain, [97.5, 100]);
  assert.deepEqual(ergoAxisOf([100]).domain[1], 100);
});

test('a curve below 100 is not stretched to it', () => {
  assert.deepEqual(ergoAxisOf([41, 58]), { domain: [40, 60], ticks: [40, 45, 50, 55, 60] });
});

test('TED below zero is on the axis', () => {
  assert.deepEqual(ergoAxisOf([-37.2, 64]), { domain: [-40, 80], ticks: [-40, -20, 0, 20, 40, 60, 80] });
});

test('the ends are ticks, every value is inside, and there is always a range to draw', () => {
  for (const values of [[0], [55.5], [100], [-100, 100], [0, 100], [3, 3.2], [89.9, 90], [12, 91]]) {
    const { domain: [low, high], ticks } = ergoAxisOf(values);
    assert.ok(low < high && high <= 100, `${values}`);
    assert.ok(values.every(v => v >= low && v <= high), `${values}`);
    assert.deepEqual([ticks[0], ticks[ticks.length - 1]], [low, high]);
    assert.ok(ticks.length <= 8, `${values}: ${ticks}`);
  }
});
