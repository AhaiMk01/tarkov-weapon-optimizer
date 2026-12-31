import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import i18n from 'i18next';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { initReactI18next } from 'react-i18next';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { toggleCollapsed } from '../../src/components/common/manifestTree.ts';
import { categorizeMods } from '../../src/components/common/modCategories.ts';
import { ALL_OPEN, collapsedKeys, modSections, sectionKeys, underFilter, withCollapsed, type CollapseState, type ModSection } from '../../src/components/common/modSections.ts';

const ROOT = 'Weapon parts & mods';
const mod = (id: string, ...rootFirst: string[]) => ({ id, category: '', handbook_categories: rootFirst.toReversed() });
type Mod = ReturnType<typeof mod>;

const MODS = [
  mod('grip1', ROOT, 'Functional', 'Foregrips'),
  mod('grip2', ROOT, 'Functional', 'Foregrips'),
  mod('grip3', ROOT, 'Functional', 'Foregrips'),
  mod('rail', ROOT, 'Functional', 'Sights'),
  mod('dot', ROOT, 'Functional', 'Sights', 'Collimators'),
  mod('irons', ROOT, 'Functional', 'Sights', 'Iron sights'),
  mod('stock', ROOT, 'Gear', 'Stocks'),
  mod('magazine', ROOT, 'Gear', 'Magazines'),
];
const sectionsOf = (all: Mod[], shown = all) => modSections(categorizeMods(all, 'Other'), shown);
const outline = (sections: readonly ModSection<Mod>[]): unknown[] =>
  sections.map(({ name, count, ownMods, children }) => [name, count, ownMods.map(m => m.id), ...(children.length ? [outline(children)] : [])]);

let server: ViteDevServer;
let html: (collapsed: ReadonlySet<string>, picks?: { included?: string[]; excluded?: string[]; owned?: string[]; shown?: Mod[] }) => string;
before(async () => {
  const translation = JSON.parse(readFileSync(new URL('../../public/locales/en.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  await i18n.use(initReactI18next).init({ lng: 'en', resources: { en: { translation } } });
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { ModSectionList } = await server.ssrLoadModule('/src/components/common/ModSectionList.tsx') as { ModSectionList: ComponentType<Record<string, unknown>> };
  html = (collapsed, { included = [], excluded = [], owned = [], shown = MODS } = {}) => renderToStaticMarkup(createElement(ModSectionList, {
    sections: sectionsOf(MODS, shown), collapsed, includedIds: new Set(included), excludedIds: new Set(excluded), ownedIds: new Set(owned), onToggle: () => {},
    renderCard: ({ id }: Mod) => createElement('i', { key: id }, id),
  }));
});
after(() => server.close());

const onScreen = (markup: string) => [...markup.matchAll(/aria-expanded="(true|false)"|mod-section-name">([^<]*)|<i>([^<]*)/g)]
  .reduce<string[]>((lines, [, open, name, card]) => {
    if (open) lines.push(open === 'true' ? '+' : '-');
    else if (name) lines[lines.length - 1] += ` ${name}`;
    else lines.push(card);
    return lines;
  }, []);
const picksOn = (markup: string) => Object.fromEntries([...markup.matchAll(/mod-section-name">([^<]*)(.*?)<\/button>/g)]
  .map(([, name, rest]) => [name, /role="img"[^>]*aria-label="([^"]*)"/.exec(rest)?.[1]])
  .filter(([, picks]) => picks));
const key = (...path: string[]) => [ROOT, ...path].join(' > ');
const EVERYTHING = ['+ Functional', '+ Foregrips', 'grip1', 'grip2', 'grip3', '+ Sights', 'rail', '+ Collimators', 'dot', '+ Iron sights', 'irons', '+ Gear', '+ Magazines', 'magazine', '+ Stocks', 'stock'];

test('the sections start below the one category that wraps every part', () => {
  assert.deepEqual(outline(sectionsOf(MODS)), [
    ['Functional', 6, [], [['Foregrips', 3, ['grip1', 'grip2', 'grip3']], ['Sights', 3, ['rail'], [['Collimators', 1, ['dot']], ['Iron sights', 1, ['irons']]]]]],
    ['Gear', 2, [], [['Magazines', 1, ['magazine']], ['Stocks', 1, ['stock']]]],
  ]);
});

test('a part outside the wrapping category does not bring the wrapper back, and a wrapper with parts of its own stays', () => {
  assert.deepEqual(sectionsOf([...MODS, mod('odd')]).map(s => s.name), ['Functional', 'Gear', 'Other']);
  assert.deepEqual(outline(sectionsOf([mod('loose', ROOT), mod('stock', ROOT, 'Gear')])), [[ROOT, 2, ['loose'], [['Gear', 1, ['stock']]]]]);
});

test('a filtered list keeps the order of the tree, counts only what it shows and drops empty categories', () => {
  assert.deepEqual(outline(sectionsOf(MODS, MODS.filter(m => ['grip2', 'irons', 'stock'].includes(m.id)))), [
    ['Functional', 2, [], [['Foregrips', 1, ['grip2']], ['Sights', 1, [], [['Iron sights', 1, ['irons']]]]]],
    ['Gear', 1, [], [['Stocks', 1, ['stock']]]],
  ]);
  assert.deepEqual(sectionsOf(MODS, []), []);
});

test('the sections are the same in a browser without Map.groupBy', () => {
  const groupBy = Object.getOwnPropertyDescriptor(Map, 'groupBy');
  const expected = outline(sectionsOf(MODS));
  try {
    delete (Map as { groupBy?: unknown }).groupBy;
    assert.deepEqual(outline(sectionsOf(MODS)), expected);
  } finally {
    if (groupBy) Object.defineProperty(Map, 'groupBy', groupBy);
  }
});

test('a collapsed branch hides everything below it and nothing else', () => {
  assert.deepEqual(onScreen(html(new Set())), EVERYTHING);
  assert.deepEqual(onScreen(html(new Set([key('Functional')]))), ['- Functional', '+ Gear', '+ Magazines', 'magazine', '+ Stocks', 'stock']);
  assert.deepEqual(onScreen(html(new Set([key('Functional', 'Sights')]))), EVERYTHING.filter(line => !['rail', '+ Collimators', 'dot', '+ Iron sights', 'irons'].includes(line)).map(line => line.replace('+ Sights', '- Sights')));
  assert.deepEqual(onScreen(html(new Set([key('Gear', 'Stocks')]))), [...EVERYTHING.slice(0, -2), '- Stocks']);
});

test('after "collapse all", opening a category shows its children still collapsed', () => {
  const all = new Set(sectionKeys(sectionsOf(MODS)));
  assert.deepEqual(onScreen(html(all)), ['- Functional', '- Gear']);
  const functional = toggleCollapsed(all, key('Functional'));
  assert.deepEqual(onScreen(html(functional)), ['+ Functional', '- Foregrips', '- Sights', '- Gear']);
  assert.deepEqual(onScreen(html(toggleCollapsed(functional, key('Functional', 'Sights')))), ['+ Functional', '- Foregrips', '+ Sights', 'rail', '- Collimators', '- Iron sights', '- Gear']);
});

test('headers count the required, banned and owned parts below them, collapsed or open', () => {
  const picks = { included: ['dot', 'rail'], excluded: ['irons', 'stock'] };
  assert.deepEqual(picksOn(html(new Set(sectionKeys(sectionsOf(MODS))), picks)), { Functional: '2 required, 1 banned', Gear: '0 required, 1 banned' });
  assert.deepEqual(picksOn(html(new Set(), picks)), {
    Functional: '2 required, 1 banned', Sights: '2 required, 1 banned', Collimators: '1 required, 0 banned',
    'Iron sights': '0 required, 1 banned', Gear: '0 required, 1 banned', Stocks: '0 required, 1 banned',
  });
  assert.deepEqual(picksOn(html(new Set(), { owned: ['stock'] })), { Gear: '1 owned', Stocks: '1 owned' });
  assert.deepEqual(picksOn(html(new Set(), { included: ['stock'], owned: ['stock'] })), { Gear: '1 required, 0 banned, 1 owned', Stocks: '1 required, 0 banned, 1 owned' });
  assert.deepEqual(picksOn(html(new Set())), {});
});

test('a filter opens every section, keeps its own toggles, and gives the manual state back when it is cleared', () => {
  const toggle = (state: CollapseState, k: string) => withCollapsed(state, toggleCollapsed(collapsedKeys(state), k));
  const manual = toggle(ALL_OPEN, 'Gear');

  const searching = underFilter(manual, 'grip');
  assert.deepEqual([...collapsedKeys(searching)], []);
  const toggled = toggle(searching, 'Foregrips');
  assert.deepEqual([...collapsedKeys(underFilter(toggled, 'grip'))], ['Foregrips']);

  assert.deepEqual([...collapsedKeys(underFilter(toggled, 'grips'))], []);
  const cleared = underFilter(toggled, '');
  assert.deepEqual([...collapsedKeys(cleared)], ['Gear']);
  assert.deepEqual([...collapsedKeys(underFilter(cleared, 'grip'))], []);
});
