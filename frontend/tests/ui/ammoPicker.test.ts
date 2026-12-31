// What the player sees of the loaded gun: the ammo picker (AmmoPicker.tsx) and the two sets of figures in the build summary (BuildSummary.tsx).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

type Component = ComponentType<Record<string, unknown>>;
let server: ViteDevServer;
let AmmoPicker: Component, BuildSummary: Component, ExploreResult: Component;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ AmmoPicker } = await server.ssrLoadModule('/src/components/common/AmmoPicker.tsx') as { AmmoPicker: Component });
  ({ BuildSummary } = await server.ssrLoadModule('/src/components/common/BuildSummary.tsx') as { BuildSummary: Component });
  ({ ExploreResult } = await server.ssrLoadModule('/src/components/explore/ExploreResult.tsx') as { ExploreResult: Component });
});
after(() => server.close());

const noop = () => {};
const stats = { total_weight: 4, true_ergo_delta: 15 };
const M855 = { id: 'm855', name: '5.56x45mm M855', short_name: 'M855', weight: 0.012, caliber: 'Caliber556x45NATO' };
const loadable = { ...M855, chambered: 1, magazines: { m50: 50 } };
const group = (picked: typeof M855 | null, caliber = M855.caliber) => ({ caliber, gunIds: ['m4'], rounds: [M855], picked, switched: false });
const words = (html: string) => [...html.matchAll(/>([^<]+)</g)].map(m => m[1]);
const picker = (props: object) => renderToStaticMarkup(createElement(AmmoPicker, { onPick: noop, onClear: noop, ...props }));
const summaryHtml = (props: object) => renderToStaticMarkup(createElement(BuildSummary, { ergonomics: 40, recoilVertical: 60, recoilHorizontal: 170, weight: 4, price: 1000, trueErgoDelta: 15, ...props }));
const summary = (props: object) => words(summaryHtml(props));

test('no round is assumed: the picker is empty and asks for one, and the switch cannot be turned on yet', () => {
  const html = picker({ groups: [group(null)], count: { checked: false, onChange: noop } });
  assert.ok(words(html).includes('ammo.invite'));
  assert.ok(words(html).includes('ammo.placeholder'));
  assert.match(html, /<button[^>]*role="switch"[^>]*disabled/);
});

test('a picked round is shown with its weight, and a search that reads no overswing has no switch', () => {
  const html = picker({ groups: [group(M855)] });
  assert.ok(words(html).some(w => w.startsWith('M855 · 0.012')), words(html).join('|'));
  assert.doesNotMatch(html, /role="switch"/);
  assert.ok(!words(html).includes('ammo.invite'));
});

test('counting without a round says the weapon counts as unloaded, and the switch can still be turned off', () => {
  const html = picker({ groups: [group(null)], count: { checked: true, onChange: noop } });
  assert.ok(words(html).includes('ammo.missing'));
  assert.doesNotMatch(html, /<button[^>]*role="switch"[^>]*disabled/);
});

test('several calibres are named, and a weapon with nothing to load says so', () => {
  const html = picker({ groups: [group(M855), group(null, 'Caliber545x39')] });
  for (const label of ['5.56x45', '5.45x39']) assert.ok(words(html).includes(label), words(html).join('|'));
  assert.deepEqual(words(picker({ groups: [] })), ['ammo.none']);
});

test('a round the player did not pick says it was switched', () => {
  assert.ok(words(picker({ groups: [{ ...group(M855), switched: true }] })).includes('ammo.switched'));
  assert.ok(!words(picker({ groups: [group(M855)] })).includes('ammo.switched'));
});

test('a compared weapon with nothing to load is named: left out while rounds are counted, without loaded figures otherwise', () => {
  const said = (checked: boolean, picked: typeof M855 | null) => words(picker({ groups: [group(picked)], count: { checked, onChange: noop }, unloadableNames: ['Flare'] })).filter(w => ['ammo.left_out', 'ammo.none_for'].includes(w));
  assert.deepEqual([said(true, M855), said(false, M855), said(true, null)], [['ammo.left_out'], ['ammo.none_for'], ['ammo.none_for']]);
});

test('a comparison of weapons with nothing to load names them; while rounds are counted it says there is nothing to compare, and the switch can be turned off', () => {
  const html = (checked: boolean) => picker({ groups: [], count: { checked, onChange: noop }, unloadableNames: ['RShG-2', 'Flare'] });
  const said = (checked: boolean) => words(html(checked)).filter(w => w.startsWith('ammo.'));
  assert.deepEqual([said(true), said(false)], [['ammo.count', 'ammo.all_left_out'], ['ammo.count', 'ammo.none_for']]);
  assert.match(html(true), /role="switch"/);
  assert.doesNotMatch(html(true), /<button[^>]*role="switch"[^>]*disabled/);
  assert.deepEqual(words(picker({ groups: [], unloadableNames: [] })), [], 'no weapon is chosen');
});

test('the results of a comparison say which weapons were left out', () => {
  const said = (leftOutNames?: string[]) => words(renderToStaticMarkup(createElement(ExploreResult, {
    run: { phase: 'running', weaponIds: ['m4'], tradeoff: 'price', askedKey: '', runs: [], fromResults: true, leftOutNames }, action: { busy: true, onRun: noop, onCancel: noop },
    sharedRequest: {}, loadOf: noop, axisLimit: null, onRecover: noop, diagnosis: null, relaxationContext: {}, onRelax: noop, onCopyBuild: noop, onOpenInOptimize: noop, viewMode: 'tree', onViewModeChange: noop,
  }))).includes('ammo.left_out');
  assert.deepEqual([said(['Flare']), said()], [true, false]);
});

/** The labels under the value of each figure of the summary, by the figure's name. */
const notesByFigure = (html: string): Record<string, string[]> => Object.fromEntries([...html.matchAll(/<div class="kpi-cell"><dt>(.*?)<\/dt><dd class="kpi-value">.*?<\/dd>(.*?)<\/div>/g)].map(m => [m[1], words(m[2])]));

test('beside the loaded figures, the unloaded weight and the unloaded ergonomics are both labelled so', () => {
  const load = { round: loadable, parts: [{ id: 'm50' }], stats };
  const notes = notesByFigure(summaryHtml({ load }));
  assert.ok(notes['ui.weight_label'].includes('ammo.unloaded_title'), JSON.stringify(notes));
  assert.ok(notes['sidebar.ergonomics'].includes('ammo.unloaded_title'), JSON.stringify(notes));
  assert.doesNotMatch(summaryHtml({ load: { ...load, round: null } }), /ammo\.unloaded_title/);
});

test('with a round the summary names both sets of figures; without one it shows the unloaded ones and says how to get the others', () => {
  const parts = [{ id: 'm50' }];
  const loaded = summary({ load: { round: { ...loadable, weight: 0.04 }, parts, stats } });
  for (const word of ['ammo.unloaded_title', 'ammo.loaded_title', 'ui.ted_label_ok', 'ui.ted_label_over', 'ui.overswing_severity']) assert.ok(loaded.includes(word), `${word} in ${loaded.join('|')}`);
  assert.ok(loaded.some(w => w.includes('6.04')), `51 rounds of 40 g in ${loaded.join('|')}`);

  const unpicked = summary({ load: { round: null, parts, stats } });
  assert.ok(unpicked.includes('ammo.result_invite') && !unpicked.includes('ammo.loaded_title'));
  assert.ok(summary({ load: { round: loadable, parts: [], stats } }).includes('ammo.no_magazine'));
  assert.ok(summary({}).every(w => !w.startsWith('ammo.')), 'a weapon with nothing to load');
});

test('the loaded TED the search found for this round is the one shown, so the border never reads as overswing and a little under it does', () => {
  const said = (loaded_ted: number, loaded_round = M855.id) => summary({ load: { round: loadable, parts: [{ id: 'm50' }], stats: { ...stats, loaded_ted, loaded_round } } }).slice(-4);
  const shows = (words: string[]) => [words.includes('ui.ted_label_ok'), words.includes('ui.ted_label_over'), words.includes('ui.overswing_severity')];
  assert.deepEqual([shows(said(2e-15)), shows(said(-0.03))], [[true, false, false], [false, true, true]]);
  assert.deepEqual(shows(said(-0.03, 'another')), [true, false, false], 'the TED of another round is not shown');
});

test('the count is written 30+1, 6 or 2 rounds, and 1 round', async () => {
  const { default: i18next } = await import('i18next');
  const { default: en } = await import('../../public/locales/en.json', { with: { type: 'json' } });
  const { I18nextProvider } = await import('react-i18next');
  const i18n = i18next.createInstance();
  await i18n.init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
  const title = (magazines: Record<string, number>, chambered: number) => words(renderToStaticMarkup(createElement(I18nextProvider, { i18n }, createElement(BuildSummary, {
    ergonomics: 40, recoilVertical: 60, recoilHorizontal: 170, weight: 4, price: 1000, trueErgoDelta: 15, load: { round: { ...loadable, magazines, chambered }, parts: [{ id: 'mag' }], stats },
  })))).find(w => w.startsWith('Fully loaded'));
  assert.deepEqual([title({ mag: 30 }, 1), title({ mag: 6 }, 0), title({}, 2), title({}, 1)],
    ['Fully loaded (30+1 rounds, M855)', 'Fully loaded (6 rounds, M855)', 'Fully loaded (2 rounds, M855)', 'Fully loaded (1 round, M855)']);
});
