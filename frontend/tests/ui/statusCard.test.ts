import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { OptimizeResponse } from '../../src/api/client';
import { certified } from '../support/certified';

type Component = ComponentType<Record<string, unknown>>;
let server: ViteDevServer;
let ResultStatusCard: Component, FailureCard: Component, ExploreStatusCard: Component, ResponsiveLayout: Component;
before(async () => {
  const en = JSON.parse(readFileSync(new URL('../../public/locales/en.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: en } }, interpolation: { escapeValue: false } });
  const load = (path: string) => server.ssrLoadModule(path) as Promise<Record<string, Component>>;
  ({ ResultStatusCard, FailureCard } = await load('/src/components/common/ResultStatus.tsx'));
  ({ ExploreStatusCard } = await load('/src/components/explore/ExploreStatus.tsx'));
  ({ ResponsiveLayout } = await load('/src/layouts/ResponsiveLayout.tsx'));
});
after(() => server.close());

const action = { label: 'Re-optimize', icon: null, running: false, cancelling: false, disabled: false, onRun: () => {}, onCancel: () => {} };
const EXACT = { lower_bound: 12.5, upper_bound: 12.5, absolute_gap: 0, tolerance: 0, nodes: 0, termination: 'optimal', engine: 'dp' } as const;
const NATIVE = { lower_bound: 12.5, upper_bound: 12.50001, absolute_gap: 0.00001, tolerance: 0.0001, nodes: 1, termination: 'optimal', engine: 'milp' } as const;
const answer = (over: Record<string, unknown> = {}): OptimizeResponse => certified({
  status: 'optimal', physical_certificate: 'certified_optimal', proof_authority: 'frontier_dp_closure', precision_request: 'precise', precision_resolved: 'precise',
  model_qualification: 'exact', moa_qualification: null, selected_items: [], selected_item_ids: [], slot_pairs: [], objective_value: 12.5, optimization: EXACT,
  solve_time_ms: 12.2, ...over,
} as Parameters<typeof certified<OptimizeResponse>>[0]);
const byMilp = { proof_authority: 'native_two_seed', optimization: NATIVE, solve_time_ms: 808 };

const textOf = (html: string) => html.replace(/<span[^>]*visibility:hidden[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]*>/g, '|').replace(/\|+/g, '|').replace(/^\||\|$/g, '');
interface Card { headline: string[]; facts: Record<string, string>; details: string; html: string }
const cardOf = (html: string): Card => ({
  headline: textOf(/<div role="(?:status|alert)".*?<\/div><\/div>/s.exec(html)?.[0] ?? '').split('|'),
  facts: Object.fromEntries([...html.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/gs)].map(m => [m[1], m[2]])),
  details: textOf(/<div id="[^"]*" class="status-drawer".*/s.exec(html)?.[0] ?? ''),
  html,
});
const result = (over: Record<string, unknown> = {}, props: Record<string, unknown> = {}): Card =>
  cardOf(renderToStaticMarkup(createElement(ResultStatusCard, { result: answer(over), stale: false, action, ...props })));
const runButtons = (html: string): number => [...html.matchAll(/<button\b(?![^>]*aria-expanded)/g)].length;

test('an optimum the DP proved: the headline, the proof, the time and the solver, and in the details that nothing scores higher', () => {
  const card = result();
  assert.deepEqual(card.headline, ['Best build', 'Proved optimal · 12 ms · DP']);
  assert.deepEqual(card.facts, { Solver: 'DP · Precise · 12 ms', 'Objective score': '12.500', 'Absolute gap': '0' });
  assert.match(card.details, /Every combination was compared/);
});

test('an optimum the MILP proved names HiGHS and gives the bounds, the gap and the tolerance', () => {
  const card = result(byMilp);
  assert.deepEqual(card.headline, ['Best build', 'Proved optimal · 808 ms · MILP']);
  assert.deepEqual(card.facts, { Solver: 'MILP (HiGHS) · Precise · 808 ms', 'Objective bounds': '[12.500, 12.500]', 'Absolute gap / tolerance': '0.0000100 / 0.000100' });
});

test('a Fast answer is an approximation by the MILP, and an unknown bound is said to be unknown', () => {
  const card = result({
    physical_certificate: 'approximate_optimal', proof_authority: undefined, precision_request: 'auto', precision_resolved: 'fast', model_qualification: 'approximate',
    optimization: { ...NATIVE, upper_bound: null, absolute_gap: null },
  });
  assert.deepEqual(card.headline, ['Build found', 'Approximate optimum · 12 ms · MILP']);
  assert.equal(card.facts.Solver, 'MILP (HiGHS) · Auto → Fast · 12 ms');
  assert.equal(card.facts['Objective bounds'], '[12.500, unknown]');
});

test('once the settings have changed the card says so and what to do, and names no proof and no solver', () => {
  assert.deepEqual(result({}, { stale: true }).headline, ['Settings changed', 'Re-optimize to update']);
  assert.deepEqual(result({}, { stale: true, action: { ...action, running: true } }).headline, ['Previous build, made with your earlier settings']);
});

test('only an answer with no build, or a failure, tints the card and is announced as an alert', () => {
  const empty = result({ status: 'infeasible', physical_certificate: 'certified_infeasible', optimization: { ...EXACT, lower_bound: null, upper_bound: null, absolute_gap: null } });
  assert.deepEqual(empty.headline, ['No build meets these constraints — loosen one.', 'Proved infeasible · 12 ms · DP']);
  assert.deepEqual(empty.facts, { Solver: 'DP · Precise · 12 ms' });
  const failure = cardOf(renderToStaticMarkup(createElement(FailureCard, { failure: { kind: 'unknown', message: 'network down' } })));
  assert.match(failure.details, /network down/);
  const background = (html: string) => /<section style="[^"]*background:([^;"]+)/.exec(html)?.[1];
  assert.equal(background(empty.html), background(failure.html));
  assert.notEqual(background(empty.html), background(result().html));
  assert.equal(background(result().html), background(result({}, { stale: true }).html));
  for (const { html } of [empty, failure]) assert.match(html, /role="alert"/);
  assert.match(result().html, /role="status"/);
});

test('a Gunsmith task with no build says it in the words of the task', () => {
  const empty = { status: 'infeasible', physical_certificate: 'certified_infeasible' };
  assert.equal(result(empty, { noBuildText: 'No build meets the requirements' }).headline[0], 'No build meets the requirements');
});

const step = (engine: 'dp' | 'milp') => ({ ...answer(engine === 'dp' ? {} : byMilp), target_index: 0, outcome: 'V', point_index: 0 });
const sweep = (id: string, engine: 'dp' | 'milp', over: Record<string, unknown> = {}) => ({
  weaponId: id, weaponName: id, phase: 'done',
  response: {
    curve_status: 'complete', points: [answer(), answer()], sweep_schedule: [{ target_index: 0, target_value: 1 }], step_outcomes: [step(engine)], total_solve_time_ms: 90,
    precision_request: 'auto', precision_resolved: 'precise', model_qualification: 'exact', moa_qualification: null,
  },
  ...over,
});
const explore = (runs: unknown[], props: Record<string, unknown> = {}): Card =>
  cardOf(renderToStaticMarkup(createElement(ExploreStatusCard, { runs, runTotal: runs.length, solveTimeMs: 90, weaponProgress: null, action, ...props })));

test('a finished sweep has a headline, its points, its time and its solver', () => {
  assert.deepEqual(explore([sweep('M4A1', 'dp')]).headline, ['Exploration complete', 'Points: 2 · 90 ms · DP']);
  assert.deepEqual(explore([sweep('M4A1', 'milp')]).headline, ['Exploration complete', 'Points: 2 · 90 ms · MILP']);
});

test('a comparison that needed both solvers says so, and the details list the weapons of each', () => {
  const card = explore([sweep('M4A1', 'dp'), sweep('AK-74', 'milp'), sweep('MP5', 'dp')]);
  assert.deepEqual(card.headline, ['Exploration complete', 'Points: 6 · 90 ms · DP + MILP']);
  assert.deepEqual(card.facts, { Solver: 'DP + MILP (HiGHS) · Auto → Precise · 90 ms', DP: 'M4A1, MP5', MILP: 'AK-74' });
});

test('a sweep that is running, or was made with other settings, says that instead', () => {
  assert.deepEqual(explore([sweep('M4A1', 'dp', { phase: 'running', launched: 2, scheduled: 9 })], { action: { ...action, running: true } }).headline, ['Computing… 2 of 9']);
  assert.deepEqual(explore([sweep('M4A1', 'dp', { stale: true })]).headline, ['Settings changed', 'Run the analysis again to update']);
});

test('a phone has one run button, in the bar of the layout; a card outside such a layout has its own', () => {
  const card = (): ReactNode => createElement(ResultStatusCard, { result: answer(), stale: false, action });
  // Rendered without a browser no breakpoint matches, which is the phone layout.
  const phone = renderToStaticMarkup(createElement(ResponsiveLayout, { left: null, right: card(), action }));
  assert.equal(runButtons(phone), 1);
  assert.equal(runButtons(/<section.*<\/section>/s.exec(phone)?.[0] ?? ''), 0);
  assert.equal(runButtons(renderToStaticMarkup(card())), 1);
});
