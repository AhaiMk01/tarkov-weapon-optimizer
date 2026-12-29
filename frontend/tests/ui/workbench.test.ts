import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

type Component = ComponentType<Record<string, unknown>>;
let server: ViteDevServer;
let SwitchRow: Component, CollapsibleSection: Component;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const load = (path: string) => server.ssrLoadModule(path) as Promise<Record<string, Component>>;
  ({ SwitchRow } = await load('/src/components/common/SwitchRow.tsx'));
  ({ CollapsibleSection } = await load('/src/components/common/Section.tsx'));
});
after(() => server.close());

test('an on/off setting is a switch named by its label, and only an on switch is marked checked', () => {
  const row = (checked: boolean) => renderToStaticMarkup(createElement(SwitchRow, { label: 'Budget Limit', checked, onChange: () => {} }));
  const off = row(false);
  assert.match(off, /role="switch"[^>]*aria-checked="false"/);
  assert.doesNotMatch(off, /ant-switch-checked/);
  assert.equal(/<label for="([^"]+)"/.exec(off)?.[1], /<button[^>]* id="([^"]+)"/.exec(off)?.[1]);
  assert.match(row(true), /ant-switch-checked/);
});

test('a section starts closed unless told otherwise', () => {
  const section = (props: object) => renderToStaticMarkup(createElement(CollapsibleSection, { label: 'Mod Filter', children: 'body', ...props }));
  assert.match(section({}), /aria-expanded="false"/);
  assert.match(section({ defaultOpen: true }), /aria-expanded="true"/);
});
