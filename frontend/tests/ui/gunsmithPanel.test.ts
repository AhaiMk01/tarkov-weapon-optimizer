import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

const task = {
  id: 't1', task_name: 'Test task', weapon_id: 'gun', weapon_name: 'Test gun', weapon_image: 'https://example.test/gun.webp',
  constraints: { min_ergonomics: 47, max_weight: 4 },
  unchecked: [{ attribute: 'width', compare: '<=', value: 5 }],
  excluded_item_ids: [],
  required_item_ids: ['grip', 'stock'], required_item_names: ['Test grip', 'Test stock'],
  implicit_required_item_ids: ['tube'], implicit_required_item_names: ['Test tube'],
  required_category_group_ids: [['c1', 'c2'], ['c3']], required_category_names: [['Scope', 'Reflex sight'], ['Foregrip']],
};
const noop = () => {};

let server: ViteDevServer;
let render: (props?: Record<string, unknown>) => string;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { GunsmithPanel } = await server.ssrLoadModule('/src/components/gunsmith/GunsmithPanel.tsx') as { GunsmithPanel: ComponentType<Record<string, unknown>> };
  render = props => renderToStaticMarkup(createElement(GunsmithPanel, {
    gunsmithTasks: [task], tasksSaved: false, onTaskChange: noop, selectedTask: task, caliber: '556x45NATO',
    partIcons: new Map([['grip', 'https://example.test/grip.webp']]),
    fleaAvailable: true, onFleaChange: noop, barterAvailable: true, onBarterChange: noop, barterExcludeDogtags: false, onBarterExcludeDogsChange: noop,
    playerLevel: 1, onPlayerLevelChange: noop, traderLevels: {}, onTraderLevelsChange: noop, ...props,
  }));
});
after(() => server.close());

const text = (html: string) => html.replace(/<[^>]*>/g, '');
const all = (html: string, tag: string) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>(.*?)</${tag}>`, 'gs'))].map(m => m[1]);
const sections = (html: string) => Object.fromEntries(all(html, 'section').map(s => {
  const [, title, count] = /^(\D+)(\d+)/.exec(text(s))!;
  return [title, { count: Number(count), html: s }];
}));

test('the weapon is named with its task and readable caliber', () => {
  assert.match(text(render()), /Test gunTest task · 5\.56x45/);
});

test('every requirement is a label with its bound, and a weight has its unit', () => {
  const shown = sections(render());
  const specs = (title: string) => all(shown[title].html, 'dt').map((label, i) => [label, all(shown[title].html, 'dd')[i]]);
  assert.deepEqual(specs('gunsmith.constraints'), [['constraints.min_ergo_tag', '≥ 47'], ['constraints.max_weight_tag', '≤ 4 ui.weight_unit']]);
  assert.deepEqual(specs('gunsmith.unchecked'), [['constraints.inventory_width', '≤ 5']]);
  assert.equal(shown['gunsmith.constraints'].count, 2);
});

test('required parts are listed with their own picture, and never with a broken one', () => {
  const rows = all(sections(render())['gunsmith.required_items'].html, 'li');
  assert.deepEqual(rows.map(text), ['Test grip', 'Test stock']);
  assert.match(rows[0], /<img[^>]*src="https:\/\/example\.test\/grip\.webp"/);
  assert.doesNotMatch(rows[1], /<img/);
  assert.deepEqual(all(sections(render())['gunsmith.implicit_required_items'].html, 'li').map(text), ['Test tube']);
});

test('the alternatives of one category requirement share a row', () => {
  const { count, html } = sections(render())['gunsmith.required_categories'];
  assert.deepEqual(all(html, 'li').map(text), ['Scope / Reflex sight', 'Foregrip']);
  assert.equal(count, 2);
});

test('a requirement the task does not have gets no heading', () => {
  const bare = { ...task, unchecked: [], required_item_ids: [], required_item_names: [], implicit_required_item_ids: [], implicit_required_item_names: [], required_category_group_ids: [], required_category_names: [] };
  assert.deepEqual(Object.keys(sections(render({ selectedTask: bare }))), ['gunsmith.constraints']);
});
