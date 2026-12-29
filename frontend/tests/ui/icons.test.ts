import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Collapse, ConfigProvider } from 'antd';
import type { ConfigProviderProps } from 'antd';
import { ESLint } from 'eslint';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';

let server: ViteDevServer;
let icons: Record<string, ComponentType<Record<string, unknown>>>;
let antdIcons: ConfigProviderProps;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  icons = await server.ssrLoadModule('/src/components/icons/index.tsx') as typeof icons;
  ({ antdIcons } = await server.ssrLoadModule('/src/components/icons/antdIcons.tsx') as { antdIcons: ConfigProviderProps });
});
after(() => server.close());

const render = (name: string, props: Record<string, unknown> = {}): string => renderToStaticMarkup(createElement(icons[name], props));
const svgAttributes = (html: string): Record<string, string> =>
  Object.fromEntries([...(/<svg([^>]*)>/.exec(html)?.[1] ?? '').matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));

test('every icon is drawn on the 16x16 grid with a round stroke in the text colour, 1.5 wide except on the tiny barter badge, and is hidden from screen readers', () => {
  const names = Object.keys(icons);
  for (const name of ['OptimizeIcon', 'ExploreIcon', 'GunsmithIcon', 'ResetIcon', 'ChevronIcon']) assert.ok(names.includes(name), name);
  for (const name of names) {
    const html = render(name);
    assert.deepEqual(svgAttributes(html), {
      viewBox: '0 0 16 16', width: '1em', height: '1em', fill: 'none', stroke: 'currentColor', 'stroke-width': name === 'BarterIcon' ? '1.75' : '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }, name);
    assert.match(html, /^<span aria-hidden="true"/, name);
    const shapes = html.replace(/^.*?<svg[^>]*>/, '');
    assert.match(shapes, /<(path|circle|rect|ellipse) /, name);
    assert.doesNotMatch(shapes, /stroke-width|(?:fill|stroke)="(?!currentColor"|none")/, name);
  }
});

test('an icon takes a class, a style and a turn, and only a loading icon spins by itself', () => {
  assert.match(render('ChevronIcon', { className: 'mine', style: { fontSize: 20 } }), /^<span aria-hidden="true" style="font-size:20px" class="anticon mine">/);
  assert.match(render('ChevronIcon', { rotate: 180 }), /<svg[^>]*style="transform:rotate\(180deg\)"/);
  assert.match(render('ReloadIcon', { spin: true }), /anticon-spin/);
  assert.match(render('LoadingIcon'), /anticon-spin/);
  assert.doesNotMatch(render('ReloadIcon'), /anticon-spin/);
});

test('a Collapse draws the shared chevron, turned down while it is open', () => {
  const chevron = /<path d="[^"]+"/.exec(render('ChevronIcon'))?.[0];
  const panel = (open: boolean) => renderToStaticMarkup(createElement(ConfigProvider, antdIcons,
    createElement(Collapse, { defaultActiveKey: open ? ['a'] : [], items: [{ key: 'a', label: 'Panel', children: null }] })));
  for (const open of [true, false]) {
    assert.ok(chevron !== undefined && panel(open).includes(chevron));
    assert.equal(panel(open).includes('rotate(-90deg)'), !open);
  }
});

test('no source file imports antd icons, and lint rejects one that does', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const offenders = readdirSync(`${root}/src`, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file) && readFileSync(`${root}/src/${file}`, 'utf8').includes('@ant-design/icons'));
  assert.deepEqual(offenders, []);
  const eslint = new ESLint({ cwd: root });
  const rejected = async (from: string) => (await eslint.lintText(`import X from '${from}'\nexport const x = X\n`, { filePath: 'src/components/probe.ts' }))[0].messages.some(m => m.ruleId === 'no-restricted-imports');
  assert.equal(await rejected('@ant-design/icons'), true);
  assert.equal(await rejected('@ant-design/icons/es/icons/ToolOutlined'), true);
  assert.equal(await rejected('./icons'), false);
});
