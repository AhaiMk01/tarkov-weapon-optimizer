import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

const noop = () => {};
const stored = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) } });

let server: ViteDevServer;
let render: (props?: Record<string, unknown>) => string;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { WeightAdjuster } = await server.ssrLoadModule('/src/components/common/WeightAdjuster.tsx') as { WeightAdjuster: ComponentType<Record<string, unknown>> };
  render = props => renderToStaticMarkup(createElement(WeightAdjuster, {
    ergoWeight: 33, recoilWeight: 34, priceWeight: 33, onWeightChange: noop, useTrueErgo: false, onUseTrueErgoChange: noop,
    useBudget: false, onUseBudgetChange: noop, maxPrice: 200000, onMaxPriceChange: noop, minErgo: 0, onMinErgoChange: noop,
    useMinMag: false, onUseMinMagChange: noop, minMagCapacity: 0, onMinMagCapacityChange: noop, availableMagCapacities: [],
    useMOA: false, onUseMOAChange: noop, maxMOA: 0, onMaxMOAChange: noop, moaRange: { base: 0, min: 0, max: 0 },
    useExactMOAFloor: false, onUseExactMOAFloorChange: noop, floor: { computing: false, view: null, error: null }, onCancelMOAFloor: noop,
    cancellingMOAFloor: false, onRetryMOAFloor: noop, preventOverswing: false, onPreventOverswingChange: noop, equipErgoPenalty: 0, onEquipErgoPenaltyChange: noop, ammo: { groups: [], onPick: noop, onClear: noop },
    ...props,
  }));
});
after(() => server.close());

const text = (html: string) => html.replace(/<[^>]*>/g, '');
const presets = (html: string) => [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/gs)].map(m => ({ on: m[1] === 'true', label: text(m[2]).replace('optimize.preset_', '') }));
const highlighted = (ergoWeight: number, recoilWeight: number, priceWeight: number) =>
  presets(render({ ergoWeight, recoilWeight, priceWeight })).filter(p => p.on).map(p => p.label);

test('all seven presets are offered and the one that matches the weights is highlighted', () => {
  assert.deepEqual(presets(render()).map(p => p.label), ['recoil', 'ergo', 'balanced', 'performance', 'recoil_focus', 'ergo_focus', 'price']);
  assert.deepEqual(highlighted(33, 34, 33), ['balanced']);
  assert.deepEqual(highlighted(48, 48, 2), ['performance']);
  assert.deepEqual(highlighted(23, 75, 2), ['recoil_focus']);
  assert.deepEqual(highlighted(75, 23, 2), ['ergo_focus']);
  assert.deepEqual(highlighted(20, 70, 10), []);
  assert.deepEqual(highlighted(0, 0, 100), ['price']);
  assert.deepEqual(highlighted(50, 30, 20), []);
});

test('TrueErgo is a labelled switch that shows its state', () => {
  const stateOf = (html: string) => {
    const id = /<label for="([^"]+)"[^>]*>optimize\.true_ergo</.exec(html)?.[1];
    const button = [...html.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map(m => m[0]).find(b => b.includes(`id="${id}"`));
    return /aria-checked="(\w+)"/.exec(button ?? '')?.[1];
  };
  assert.equal(stateOf(render()), 'false');
  assert.equal(stateOf(render({ useTrueErgo: true })), 'true');
});

test('the remembered view opens: the triangle by default, or three sliders', () => {
  const view = () => {
    const html = render();
    return { triangle: html.includes('ternary-plot'), sliders: [...html.matchAll(/role="slider"/g)].length };
  };
  assert.deepEqual(view(), { triangle: true, sliders: 0 });
  stored.set('weightUiSliders', 'true');
  assert.deepEqual(view(), { triangle: false, sliders: 3 });
  stored.clear();
});

test('the price slider stops at 1, the other two reach 0', () => {
  stored.set('weightUiSliders', 'true');
  const sliders = [...render().matchAll(/<div[^>]*role="slider"[^>]*>/g)].map(m => [/aria-label="([^"]+)"/.exec(m[0])?.[1], /aria-valuemin="(\d+)"/.exec(m[0])?.[1]]);
  stored.clear();
  assert.deepEqual(sliders, [['sidebar.ergonomics', '0'], ['item.recoil', '0'], ['sidebar.price', '1']]);
});

test('weights that are all zero leave the triangle handle in the middle', () => {
  assert.doesNotMatch(render({ ergoWeight: 0, recoilWeight: 0, priceWeight: 0 }), /NaN/);
});
