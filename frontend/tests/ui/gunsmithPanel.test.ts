import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { taskLabel, taskMatches } from '../../src/components/gunsmith/taskLabel';

const task = {
  id: 't1', task_name: 'Test task', weapon_id: 'gun', weapon_name: 'Test gun', weapon_short_name: 'TG-1', weapon_image: 'https://example.test/gun.webp',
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

const named = (task_name: string, weapon_name: string, weapon_short_name?: string) => ({ task_name, weapon_name, weapon_short_name });

test('the task list has a name for screen readers', () => {
  assert.match(render(), /<input[^>]*aria-label="gunsmith\.select_task"[^>]*role="combobox"|<input[^>]*role="combobox"[^>]*aria-label="gunsmith\.select_task"/);
});

test('the task list shows the task with the short name of its weapon', () => {
  assert.match(text(render()), /Test task · TG-1/);
});

test('a task that already names its weapon does not repeat it, however the name is written', () => {
  for (const [task_name, weapon_name, short] of [
    ['Gunsmith - AK-105', 'Kalashnikov AK-105 5.45x39 assault rifle', 'AK-105'],
    ['枪匠 - AK-105', 'AK-105 5.45x39 突击步枪', 'AK-105'],
    ['Gunsmith - HK MP5', 'HK MP5 9x19 submachine gun (Navy 3 Round Burst)', 'MP5'],
    ['Оружейник. АС «Вал»', 'Автомат Специальный АС "Вал" 9x39', 'АС "Вал"'],
    ['Оружейник. \u041c\u0420-133', 'Помповое ружье MP-133 12к', 'MP-133'],
    ['Gunsmith - Model 870', 'Remington Model 870 12ga pump-action shotgun', 'M870'],
    ['Armaiolo - Modello 870', 'Fucile a pompa Remington modello 870 calibro 12', 'M870'],
    ['건스미스 - 모델 870', 'Remington Model 870 12게이지 펌프액션 산탄총', 'M870'],
  ]) assert.equal(taskLabel(named(task_name, weapon_name, short)), task_name);
});

test('a task that does not name its weapon gets the short name, so the tasks of one quest differ', () => {
  const labels = [
    named('Gunsmith Master - Part 1', 'HK 416A5 5.56x45 assault rifle', 'HK 416A5'),
    named('Gunsmith Master - Part 8', 'Remington Model 700 7.62x51 bolt-action sniper rifle', 'M700'),
    named('Gunsmith Master - Part 12', 'ORSIS T-5000M 7.62x51 bolt-action sniper rifle', 'T-5000M'),
    named('Gunsmith Master - Part 12', 'PP-19-01 Vityaz 9x19 submachine gun', 'PP-19-01'),
    named('Gunsmith Master - Part 12', 'Glock 17 9x19 pistol', 'Glock 17'),
    named('Gunsmith - Model 8700', 'Remington Model 870 12ga pump-action shotgun', 'M870'),
    named('Hell on Earth - Part 1', 'MP-43-1C 12ga double-barrel shotgun'),
  ].map(taskLabel);
  assert.deepEqual(labels, [
    'Gunsmith Master - Part 1 · HK 416A5', 'Gunsmith Master - Part 8 · M700', 'Gunsmith Master - Part 12 · T-5000M', 'Gunsmith Master - Part 12 · PP-19-01',
    'Gunsmith Master - Part 12 · Glock 17', 'Gunsmith - Model 8700 · M870', 'Hell on Earth - Part 1 · MP-43-1C 12ga double-barrel shotgun',
  ]);
});

test('a task is found by its name, its weapon in full and the short name, also where the list does not show them', () => {
  const ak = named('Gunsmith - AK-105', 'Kalashnikov AK-105 5.45x39 assault rifle', 'AK-105');
  const hk = named('Gunsmith Master - Part 1', 'HK 416A5 5.56x45 assault rifle', 'HK 416A5');
  const shotgun = named('Gunsmith - Model 870', 'Remington Model 870 12ga pump-action shotgun', 'M870');
  const found = (query: string) => [ak, hk, shotgun].filter(task => taskMatches(task, query)).map(task => task.task_name);
  assert.deepEqual(found('assault rifle'), [ak.task_name, hk.task_name]);
  assert.deepEqual(found('Kalashnikov'), [ak.task_name]);
  assert.deepEqual(found('HK 416A5'), [hk.task_name]);
  assert.deepEqual(found('gunsmith master'), [hk.task_name]);
  assert.deepEqual(found('m870'), [shotgun.task_name]);
});
