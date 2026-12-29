import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

type Component = ComponentType<Record<string, unknown>>;
let server: ViteDevServer;
let BuildSummary: Component, UsingPresetCard: Component;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const load = (path: string) => server.ssrLoadModule(path) as Promise<Record<string, Component>>;
  ({ BuildSummary } = await load('/src/components/common/BuildSummary.tsx'));
  ({ UsingPresetCard } = await load('/src/components/common/UsingPresetCard.tsx'));
});
after(() => server.close());

const preset = {
  id: 'preset', name: 'Test rifle SOPMOD', price: 85000, receiver_id: 'gun', items: [{ itemId: 'grip', count: 4 }], source: 'mechanic', trader_level: 2,
  icon: 'https://example.test/icon.webp', image_large: 'https://example.test/512.webp', acquisition: { source: 'offer' },
};
const receiver = { ...preset, id: 'gun', name: 'Test rifle', items: [] };
const part = {
  id: 'grip', instanceId: 'grip#1', name: 'Test grip', price: 0, ergonomics: 7, recoil_modifier: 0, acquisition: { source: 'preset', presetId: 'preset', offerSource: null, offerIndex: null },
};
const stats = { ergonomics: 50, recoilVertical: 60, recoilHorizontal: 170, weight: 3, price: 176080, moa: 1.8 };

const words = (html: string) => [...html.matchAll(/>([^<]+)</g)].map(m => m[1]);
const summary = (props: object) => renderToStaticMarkup(createElement(BuildSummary, { ...stats, ...props }));
const strip = (base: object, retainedItems: object[] = []) =>
  renderToStaticMarkup(createElement(UsingPresetCard, { preset: base, retainedItems, usage: { supplied: 4, installed: retainedItems.length }, viewMode: 'detailed' }));

test('the hero shows the large picture and the name of the preset, or of the bare receiver, beside the numbers', () => {
  for (const base of [preset, receiver]) {
    const html = summary({ base });
    assert.match(html, /<img src="https:\/\/example\.test\/512\.webp"/);
    assert.ok(words(html).includes(base.name));
    assert.ok(words(html).includes('₽176,080'));
  }
  assert.match(summary({ base: { ...preset, image_large: undefined } }), /<img src="https:\/\/example\.test\/icon\.webp"/);
  assert.doesNotMatch(summary({ base: { ...preset, image_large: undefined, icon: undefined } }), /<img/);
});

test('the strip shows the seller portrait with its level, the kind of base and the price', () => {
  const bought = strip(preset);
  assert.match(bought, /<img src="[^"]*traders\/mechanic\.webp"/);
  assert.match(bought, /role="img" aria-label="Mechanic LL2"/);
  for (const word of ['ui.base_preset_used', 'LL2', '₽85,000']) assert.ok(words(bought).includes(word), word);
  assert.ok(words(strip(receiver)).includes('ui.naked_receiver'));

  const bartered = strip({ ...preset, source: 'barter:mechanic', barter_requirements: [{ name: 'Screws', count: 2, unit_price: 100 }] });
  assert.match(bartered, /tabindex="0" aria-label="[^"]*ui\.barter_details"/);
});

test('an owned receiver has neither a seller nor a price', () => {
  const owned = strip({ ...receiver, price: 0, source: undefined, trader_level: undefined, acquisition: { source: 'owned' } });
  assert.ok(words(owned).includes('ui.acq_owned'));
  assert.doesNotMatch(owned, /traders\/|₽/);
});

test('the parts kept from the preset are counted and start closed; without any there is nothing to open', () => {
  const kept = strip(preset, [part]);
  assert.match(kept.replace(/<!-- -->/g, ''), />1 \/ 4</);
  assert.match(kept, /aria-expanded="false"/);
  assert.doesNotMatch(strip(preset), /aria-expanded/);
});
