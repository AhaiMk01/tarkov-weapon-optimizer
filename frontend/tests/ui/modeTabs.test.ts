import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

let server: ViteDevServer;
let ModeTabs: ComponentType<Record<string, unknown>>;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ ModeTabs } = await server.ssrLoadModule('/src/components/common/ModeTabs.tsx') as { ModeTabs: typeof ModeTabs });
});
after(() => server.close());

test('the modes are a named tab list, and only the open tab is selected and in the tab order', () => {
  const tabs = [{ key: 'optimize', icon: null, label: 'Optimize' }, { key: 'explore', icon: null, label: 'Explore' }, { key: 'gunsmith', icon: null, label: 'Gunsmith' }];
  const html = renderToStaticMarkup(createElement(ModeTabs, { label: 'Mode', tabs, value: 'explore', onChange: () => {}, panelId: 'panel' }));
  assert.match(html, /role="tablist"[^>]*aria-label="Mode"|aria-label="Mode"[^>]*role="tablist"/);
  const shown = [...html.matchAll(/<button([^>]*)>.*?<\/button>/g)].map(([markup, attributes]) => ({
    name: markup.replace(/<[^>]+>/g, ''),
    role: /role="(\w+)"/.exec(attributes)?.[1],
    selected: /aria-selected="(\w+)"/.exec(attributes)?.[1],
    tabIndex: /tabindex="(-?\d)"/i.exec(attributes)?.[1],
    controls: /aria-controls="(\w+)"/.exec(attributes)?.[1],
  }));
  assert.deepEqual(shown, [
    { name: 'Optimize', role: 'tab', selected: 'false', tabIndex: '-1', controls: 'panel' },
    { name: 'Explore', role: 'tab', selected: 'true', tabIndex: '0', controls: 'panel' },
    { name: 'Gunsmith', role: 'tab', selected: 'false', tabIndex: '-1', controls: 'panel' },
  ]);
});
