// The Tree view (src/components/common/ManifestTreeView.tsx), rendered to HTML through Vite: the weapon encloses every part, each part is nested
// in the part it is mounted on, and a collapsed row hides exactly what is under it.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { ItemDetail, PresetDetail } from '../../src/api/client';
import { buildManifestTree, WEAPON_ROW_ID } from '../../src/components/common/manifestTree';

const part = (id: string, extra: Partial<ItemDetail> = {}): ItemDetail => ({
  id, instanceId: `${id}#1`, name: `Test ${id}`, price: 1234, source: 'mechanic', trader_level: 2, ergonomics: 3, recoil_modifier: -0.02,
  handbook_categories: ['Leaf type', 'Middle type', 'Mods'], ...extra,
});
const mounted = (parent: string, child: string) => ({ parentInstanceId: `${parent}#1`, childInstanceId: `${child}#1`, slotId: `s_${child}`, itemId: child });
const base: PresetDetail = { id: 'gun-preset', receiver_id: 'gun', name: 'Test gun', price: 54321, source: 'prapor', trader_level: 3, items: [], acquisition: { source: 'offer' } };
const stock: Partial<ItemDetail> = { acquisition: { source: 'preset', presetId: 'gun-preset', offerSource: null, offerIndex: null } };

// gun -> handguard (preset) -> rail -> mount -> optic, and gun -> grip
const tree = buildManifestTree({
  selected_preset: base,
  selected_items: [part('handguard', stock), part('rail'), part('mount'), part('optic'), part('grip')],
  slot_pairs: [mounted('gun', 'handguard'), mounted('handguard', 'rail'), mounted('rail', 'mount'), mounted('mount', 'optic'), mounted('gun', 'grip')],
});

let server: ViteDevServer;
let render: (props?: Record<string, unknown>) => string;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { ManifestTreeView } = await server.ssrLoadModule('/src/components/common/ManifestTreeView.tsx') as { ManifestTreeView: ComponentType<Record<string, unknown>> };
  render = props => renderToStaticMarkup(createElement(ManifestTreeView, { tree, collapsedIds: new Set(), onCollapsedChange: () => {}, ...props }));
});
after(() => server.close());

/** Every name on screen with the number of lists it is nested in. */
function outline(html: string): Record<string, number> {
  const depths: Record<string, number> = {};
  let depth = 0;
  for (const [token, name] of html.matchAll(/<ul\b|<\/ul>|<button[^>]*class="copy-name"[^>]*>([^<]*)/g)) {
    if (token === '</ul>') depth--;
    else if (name === undefined) depth++;
    else depths[name] = depth;
  }
  return depths;
}
const buttons = (html: string, state: string) => [...html.matchAll(new RegExp(`<button[^>]*aria-label="ui\\.${state}: ([^"]*)"`, 'g'))].map(m => m[1]);

test('the weapon encloses every part, and each part is one level below the part it is mounted on', () => {
  assert.deepEqual(outline(render()), { 'Test gun': 0, 'Test handguard': 1, 'Test rail': 2, 'Test mount': 3, 'Test optic': 4, 'Test grip': 1 });
});

test('the weapon row says what the base is and what it costs', () => {
  const row = render({ collapsedIds: new Set([WEAPON_ROW_ID]) });
  assert.match(row, />ui\.base_preset_used</);
  assert.match(row, />₽54,321</);
  assert.match(row, />Prapor LL3</);
});

test('collapsing a part hides what is under it and nothing else', () => {
  const html = render({ collapsedIds: new Set(['rail#1']) });
  assert.deepEqual(Object.keys(outline(html)), ['Test gun', 'Test handguard', 'Test rail', 'Test grip']);
  assert.deepEqual(buttons(html, 'expand_branch'), ['Test rail']);
  assert.deepEqual(buttons(html, 'collapse_branch'), ['Test gun', 'Test handguard']);
});

test('collapsing the weapon hides every part', () => {
  assert.deepEqual(Object.keys(outline(render({ collapsedIds: new Set([WEAPON_ROW_ID]) }))), ['Test gun']);
});

test('expand all and collapse all show only when a part has parts under it', () => {
  const flat = buildManifestTree({ selected_preset: base, selected_items: [part('grip')], slot_pairs: [mounted('gun', 'grip')] });
  assert.match(render(), />ui\.expand_all<.*>ui\.collapse_all</s);
  assert.doesNotMatch(render({ tree: flat }), /ui\.expand_all|ui\.collapse_all/);
});

test('a preset part is tagged; a row shows the leaf category and keeps the full path as its title', () => {
  const html = render();
  assert.equal(html.match(/>ui\.acq_preset</g)?.length, 1);
  assert.match(html, /title="Mods &gt; Middle type &gt; Leaf type"[^>]*>Leaf type</);
});

test('without handlers there is no lock or ban button; a locked part and a banned part are pressed', () => {
  const pressed = (html: string) => [...html.matchAll(/<button[^>]*aria-pressed="true"/g)].map(([tag]) => /aria-label="([^"]*)"/.exec(tag)?.[1]);
  assert.doesNotMatch(render(), /aria-pressed/);
  const html = render({ lockedIds: ['grip'], excludedIds: ['optic'], onToggleLock: () => {}, onToggleExclude: () => {} });
  assert.deepEqual(pressed(html).sort(), ['ui.ban_action_tooltip_remove: Test optic', 'ui.lock_action_tooltip_remove: Test grip']);
});
