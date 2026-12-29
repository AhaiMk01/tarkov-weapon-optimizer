import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

let server: ViteDevServer;
let render: (currentId?: string) => string;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { WeaponLegend } = await server.ssrLoadModule('/src/components/explore/WeaponLegend.tsx') as { WeaponLegend: ComponentType<Record<string, unknown>> };
  const weapons = [{ id: 'a', name: 'Test rifle', color: 'red' }, { id: 'b', name: 'Test pistol', color: 'blue' }];
  render = currentId => renderToStaticMarkup(createElement(WeaponLegend, { weapons, currentId }));
});
after(() => server.close());

test('every weapon is named beside the colour of its curve', () => {
  assert.deepEqual([...render().matchAll(/background:(\w+)"><\/span>([^<]+)/g)].map(m => [m[1], m[2]]), [['red', 'Test rifle'], ['blue', 'Test pistol']]);
});

test('only the inspected weapon is marked as current', () => {
  const current = (html: string) => [...html.matchAll(/aria-current="true"><span[^>]*><\/span>([^<]+)/g)].map(m => m[1]);
  assert.deepEqual(current(render('b')), ['Test pistol']);
  assert.deepEqual(current(render()), []);
});
