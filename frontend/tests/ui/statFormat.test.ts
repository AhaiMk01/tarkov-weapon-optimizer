import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice, statView, type StatKind } from '../../src/components/common/statFormat';

const t = (key: string) => ({ 'ui.weight_unit': 'kg' })[key] ?? key;

test('each kind of number has one text and one tone', () => {
  const cases: [StatKind, number, string, string | undefined][] = [
    ['price', 705, '₽705', undefined],
    ['ergo', 57, '57.0', undefined],
    ['recoil', 60.24, '60.2', undefined],
    ['moa', 1.8216, '1.822', undefined],
    ['weight', 0.05, '0.05 kg', 'secondary'],
    ['ted', 52.3, '+52.3', 'success'],
    ['ted', 0, '0.0', 'success'],
    ['ted', -16.7, '-16.7', 'error'],
    ['partErgo', 7, '+7', undefined],
    ['partErgo', -3.5, '-3.5', 'error'],
    ['partRecoil', -0.225, '-22.5%', undefined],
    ['partRecoil', 0.015, '+1.5%', 'error'],
    ['partTed', 3.4, '+3.4', undefined],
    ['partTed', -16.7, '-16.7', 'error'],
    ['partAccuracy', -2, '-2%', undefined],
    ['sightingRange', 800, '800 m', undefined],
  ];
  for (const [kind, value, text, tone] of cases) assert.deepEqual(statView(kind, value, t), { text, tone }, `${kind} ${value}`);
});

test('a number that is not finite is a dash without a tone', () => {
  for (const kind of ['ted', 'price', 'weight', 'partErgo'] as const) assert.deepEqual(statView(kind, NaN, t), { text: '—', tone: undefined }, kind);
  assert.deepEqual(statView('ted', Infinity, t), { text: '—', tone: undefined });
});

test('a price has the thousands separators of the locale', () => {
  assert.equal(formatPrice(943_625), `₽${(943_625).toLocaleString()}`);
});
