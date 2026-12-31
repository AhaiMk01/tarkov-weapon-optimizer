import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ConfigProvider } from 'antd';
import { createServer, type ViteDevServer } from 'vite';
import { LIFT_BY_BRIGHTNESS, PICTURE_LIFT } from '../../src/theme/pictureTone';
import type { ThemeId } from '../../src/theme/themes';

type Component = ComponentType<Record<string, unknown>>;
let server: ViteDevServer;
let ids: ThemeId[];
let schemeOf: (id: ThemeId) => string;
let imageIn: (id: ThemeId, props: object) => string | undefined;
let isLit: (id: ThemeId, props: object) => boolean;
let pictureFor: (onDark: boolean, icon?: string, cutout?: string, failed?: string) => string | undefined;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { PartIcon } = await server.ssrLoadModule('/src/components/common/PartIcon.tsx') as { PartIcon: Component };
  const { themes } = await server.ssrLoadModule('/src/theme/themes.ts') as typeof import('../../src/theme/themes');
  const { antdTheme } = await server.ssrLoadModule('/src/theme/antdTheme.ts') as typeof import('../../src/theme/antdTheme');
  ({ pictureFor } = await server.ssrLoadModule('/src/components/common/usePicture.ts') as { pictureFor: typeof pictureFor });
  ids = Object.keys(themes) as ThemeId[];
  schemeOf = id => themes[id].scheme;
  const markup = (id: ThemeId, props: object) =>
    renderToStaticMarkup(createElement(ConfigProvider, { theme: antdTheme(id) }, createElement(PartIcon, { size: 48, fallback: 'no picture', ...props })));
  imageIn = (id, props) => /<img [^>]*src="([^"]*)"/.exec(markup(id, props))?.[1];
  isLit = (id, props) => /<img [^>]*class="lit-picture"/.test(markup(id, props));
});
after(() => server.close());

test('a light theme shows the cutout, a dark theme the icon tile, and no theme asks for both', () => {
  for (const id of ids) {
    assert.equal(imageIn(id, { src: 'tile.webp', cutout: 'cutout.webp' }), schemeOf(id) === 'light' ? 'cutout.webp' : 'tile.webp', id);
  }
});

test('a part without a cutout keeps its icon tile, and a part without any picture shows the fallback', () => {
  for (const id of ids) {
    assert.equal(imageIn(id, { src: 'tile.webp' }), 'tile.webp', id);
    assert.equal(imageIn(id, {}), undefined, id);
  }
});

test('a cutout that did not load leaves the icon tile, until the part has another cutout', () => {
  assert.equal(pictureFor(false, 'tile.webp', 'cutout.webp', 'cutout.webp'), 'tile.webp');
  assert.equal(pictureFor(false, 'tile.webp', 'next.webp', 'cutout.webp'), 'next.webp');
  assert.equal(pictureFor(false, undefined, 'cutout.webp', 'cutout.webp'), undefined);
});

test('the shadows of a cutout are lifted, those of an icon tile are not', () => {
  for (const id of ids) {
    assert.equal(isLit(id, { src: 'tile.webp', cutout: 'cutout.webp' }), schemeOf(id) === 'light', id);
    assert.equal(isLit(id, { src: 'tile.webp' }), false, id);
  }
});

test('the lift keeps the order of the tones and leaves the highlights alone', () => {
  const last = LIFT_BY_BRIGHTNESS.length - 1;
  const lifted = LIFT_BY_BRIGHTNESS.map((share, i) => (i / last) * (1 + PICTURE_LIFT * share));
  for (let i = 1; i <= last; i++) assert.ok(lifted[i] > lifted[i - 1], `brightness ${i / last}`);
  for (let i = Math.ceil(last * 0.75); i <= last; i++) assert.ok(lifted[i] - i / last < 0.01, `brightness ${i / last}`);
});
