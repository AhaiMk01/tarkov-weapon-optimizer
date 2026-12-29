// The build manifest (src/components/common/BuildManifest.tsx), rendered to HTML through Vite: what a player needs to buy comes first, TED only when
// it was asked for, no lock or ban button where nothing would happen, one control for the view, and numbers coloured only when they hurt the build.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

const part = {
  id: 'grip', instanceId: 'grip#1', name: 'Test grip', icon: 'https://example.test/grip.webp', price: 12345, source: 'mechanic', trader_level: 2,
  ergonomics: 7, recoil_modifier: -0.02, ted_delta: 3.4, weight: 0.12, handbook_categories: ['Pistol grips'],
  acquisition: { source: 'offer', presetId: null, offerSource: 'mechanic', offerIndex: 0 },
};
const result = { selected_items: [part], selected_item_ids: ['grip'], slot_pairs: [] };

let server: ViteDevServer;
let render: (props?: Record<string, unknown>) => string;
let renderSeller: (props: Record<string, unknown>) => string;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { BuildManifest } = await server.ssrLoadModule('/src/components/common/BuildManifest.tsx') as { BuildManifest: ComponentType<Record<string, unknown>> };
  const { TraderIcon } = await server.ssrLoadModule('/src/components/ItemRow.tsx') as { TraderIcon: ComponentType<Record<string, unknown>> };
  renderSeller = props => renderToStaticMarkup(createElement(TraderIcon, props));
  render = props => renderToStaticMarkup(createElement(BuildManifest, { result, viewMode: 'table', onViewModeChange: () => {}, ...props }));
});
after(() => server.close());

const headers = (html: string): string[] => [...html.matchAll(/<th\b[^>]*>(.*?)<\/th>/gs)].map(m => m[1].replace(/<[^>]*>/g, ''));

test('price and trader follow the part, the category is last, and TED is left out unless it was asked for', () => {
  const plain = ['ui.table_item', 'sidebar.price', 'ui.table_trader', 'sidebar.ergonomics', 'item.recoil', 'ui.weight_label', 'ui.table_category'];
  assert.deepEqual(headers(render()), plain);
  assert.deepEqual(headers(render({ showTed: true })), plain.toSpliced(5, 0, 'ui.ted_part_label'));
});

test('a TED cell is the number alone, and the part has its thumbnail', () => {
  const html = render({ showTed: true });
  assert.match(html, />\+3\.4</);
  assert.match(html, /<img[^>]*src="https:\/\/example\.test\/grip\.webp"/);
});

test('without handlers there is no lock or ban button; with them each part has both', () => {
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*aria-label="([^"]*: Test grip)"/g)].map(m => m[1]);
  assert.deepEqual(buttons(render()), []);
  assert.deepEqual(buttons(render({ onToggleLock: () => {}, onToggleExclude: () => {} })),
    ['ui.lock_action_tooltip_add: Test grip', 'ui.ban_action_tooltip_add: Test grip']);
});

test('a seller portrait shows the level and the name, and gives the whole label to screen readers and the tooltip', () => {
  const words = (html: string) => [...html.matchAll(/>([^<]+)</g)].map(m => m[1]);

  const bought = renderSeller({ source: 'mechanic', traderLevel: 2 });
  assert.deepEqual(words(bought), ['LL2', 'Mechanic']);
  assert.match(bought, /aria-label="Mechanic LL2"/);
  assert.match(bought, /title="Mechanic LL2"/);

  const bartered = renderSeller({ source: 'barter:mechanic', traderLevel: 3, barterRequirements: [{ name: 'Screws', count: 2, unit_price: 100 }] });
  assert.deepEqual(words(bartered), ['LL3', 'Mechanic']);
  assert.deepEqual([bought, bartered].map(html => html.includes('<svg')), [false, true]);
  assert.match(bartered, /aria-label="Mechanic LL3 \(ui\.barter_badge_long\): ui\.barter_details"/);

  assert.deepEqual(words(renderSeller({ source: 'fleaMarket' })), ['sidebar.flea_market_access']);
});

test('one control chooses between Detailed, Tree and Table', () => {
  for (const viewMode of ['detailed', 'tree', 'table']) {
    const html = render({ viewMode });
    assert.deepEqual([...html.matchAll(/ant-segmented-item-label"[^>]*>([^<]*)</g)].map(m => m[1]), ['ui.detailed', 'ui.tree_view', 'ui.table_view']);
    assert.doesNotMatch(html, /type="checkbox"/);
    assert.match(html, /Test grip/);
  }
});

const colored = (html: string, text: string): boolean => {
  const style = new RegExp(`<span style="([^"]*)">${text.replace(/[+.]/g, '\\$&')}</span>`).exec(html)?.[1];
  assert.ok(style !== undefined, `${text} is not shown`);
  return /(^|;)color:/.test(style);
};

test('the table has no pills; only a number that hurts the build is coloured', () => {
  const helps = render({ showTed: true });
  assert.doesNotMatch(helps, /ant-tag/);
  for (const text of ['₽12,345', '+7', '-2.0%', '+3.4']) assert.equal(colored(helps, text), false, text);

  const hurts = render({ showTed: true, result: { ...result, selected_items: [{ ...part, ergonomics: -7, recoil_modifier: 0.02, ted_delta: -16.7 }] } });
  for (const text of ['-7', '+2.0%', '-16.7']) assert.equal(colored(hurts, text), true, text);
});

test('a part that costs nothing says why', () => {
  const free = (source: string, price = 0) => render({ result: { ...result, selected_items: [{ ...part, price, acquisition: { ...part.acquisition, source } }] } });
  assert.match(free('owned'), /₽0<\/span> <span[^>]*>\(ui\.acq_owned\)/);
  assert.match(free('offer'), /₽0<\/span> <span[^>]*>\(ui\.acq_lot\)/);
  assert.doesNotMatch(render(), /ui\.acq_/);
});

test('the loyalty level is apart from the trader, so the levels line up; a seller without levels has none', () => {
  const cell = (props: Record<string, unknown>) => render({ result: { ...result, selected_items: [{ ...part, ...props }] } });
  assert.match(cell({}), />Mechanic<\/span><\/span><span[^>]*>LL2<\/span>/);
  assert.match(cell({ source: 'barter:mechanic' }), />Mechanic<\/span> \(ui\.barter_badge_long\)<\/span><span[^>]*>LL2<\/span>/);
  assert.doesNotMatch(cell({ source: 'fleaMarket', trader_level: undefined }), />LL/);
});

test('a build made only of preset parts says so, and a bare receiver says it has none', () => {
  const preset = { id: 'preset', receiver_id: 'gun', name: 'Test gun', price: 0, items: [{ itemId: 'grip', count: 1 }], acquisition: { source: 'offer' } };
  const fromPreset = { ...part, acquisition: { source: 'preset', presetId: 'preset', offerSource: null, offerIndex: null } };
  const shown = (selected_items: object[], viewMode: string) => render({ result: { ...result, selected_preset: preset, selected_items }, viewMode });
  for (const viewMode of ['detailed', 'table']) {
    assert.match(shown([fromPreset], viewMode), />ui\.all_from_preset</);
    assert.match(shown([], viewMode), />ui\.none</);
    assert.doesNotMatch(shown([fromPreset, part], viewMode), />ui\.(all_from_preset|none)</);
  }
});
