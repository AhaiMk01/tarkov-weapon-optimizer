import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import { createRunClick } from '../../src/components/common/runClick';

let server: ViteDevServer;
let RunButton: ComponentType<Record<string, unknown>>;
before(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: {} });
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ RunButton } = await server.ssrLoadModule('/src/components/common/RunButton.tsx') as { RunButton: typeof RunButton });
});
after(() => server.close());

const render = (state: { running?: boolean; cancelling?: boolean; disabled?: boolean }): { shown: string[]; reserved: number; button: string } => {
  const html = renderToStaticMarkup(createElement(RunButton, {
    label: 'Run it', icon: null, running: false, cancelling: false, disabled: false, onRun: () => {}, onCancel: () => {}, ...state,
  }));
  return {
    shown: [...html.matchAll(/visibility:visible">([^<]*)</g)].map(m => m[1]),
    reserved: [...html.matchAll(/grid-area:1 ?\/ ?1/g)].length,
    button: /<button[^>]*>/.exec(html)?.[0] ?? '',
  };
};
const isDisabled = (button: string): boolean => / disabled(=|>|\s)/.test(button);

test('one button names what a click does: run, cancel, then cancelling', () => {
  assert.deepEqual(render({}).shown, ['Run it']);
  assert.deepEqual(render({ running: true }).shown, ['ui.cancel_btn']);
  assert.deepEqual(render({ running: true, cancelling: true }).shown, ['ui.cancelling']);
});

test('every state reserves room for all three labels, so the width does not jump', () => {
  for (const state of [{}, { running: true }, { running: true, cancelling: true }]) assert.equal(render(state).reserved, 3);
});

test('a missing pick disables a start, never a cancel', () => {
  assert.equal(isDisabled(render({ disabled: true }).button), true);
  assert.equal(isDisabled(render({ disabled: true, running: true }).button), false);
});

test('while cancelling the button is announced as unavailable and stays focusable', () => {
  const { button } = render({ running: true, cancelling: true });
  assert.match(button, /aria-disabled="true"/);
  assert.equal(isDisabled(button), false);
});

const clicker = () => {
  let now = 1000;
  const calls: string[] = [];
  const click = createRunClick(() => now);
  return {
    calls,
    at: (ms: number, running: boolean): void => {
      now = 1000 + ms;
      click({ running, onRun: () => calls.push('run'), onCancel: () => calls.push('cancel') });
    },
  };
};

test('the second press of a double press does not cancel the run the first one started', () => {
  const { calls, at } = clicker();
  at(0, false);
  assert.deepEqual(calls, ['run']);
  at(1, true);
  at(249, true);
  assert.deepEqual(calls, ['run']);
});

test('a cancel is heard from 250 ms after the start, and an ignored press does not extend the wait', () => {
  const { calls, at } = clicker();
  at(0, false);
  at(200, true);
  at(250, true);
  assert.deepEqual(calls, ['run', 'cancel']);
});

test('repeated cancels are all passed on, and a run it did not start is cancelled at once', () => {
  const { calls, at } = clicker();
  at(0, true);
  at(1, true);
  assert.deepEqual(calls, ['cancel', 'cancel']);
});
