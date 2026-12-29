// The Table view of the build manifest (src/components/common/BuildManifest.tsx), rendered to HTML through Vite: what a player needs to buy comes
// first, TED only when it was asked for, and no lock or ban button where nothing would happen.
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
  const plain = ['ui.table_item', 'sidebar.price', 'ui.table_trader', 'sidebar.ergonomics', 'ui.vert_recoil', 'ui.weight_label', 'ui.table_category'];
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
  assert.deepEqual(words(bartered), ['ui.barter_badge_short', 'LL3', 'Mechanic']);
  assert.match(bartered, /aria-label="Mechanic LL3 \(ui\.barter_badge_long\): ui\.barter_details"/);

  assert.deepEqual(words(renderSeller({ source: 'fleaMarket' })), ['sidebar.flea_market_access']);
});
