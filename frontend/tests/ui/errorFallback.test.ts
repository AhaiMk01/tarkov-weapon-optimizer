import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FallbackProps } from 'react-error-boundary';
import { createCache, extractStyle, StyleProvider } from '@ant-design/cssinjs';
import { createServer } from 'vite';
import { contrastRatio } from '../../src/theme/contrast';
import { themes } from '../../src/theme/themes';

async function renderFallback(themeId: string): Promise<{ html: string; css: string }> {
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (key: string) => (key === 'theme' ? themeId : null) }, configurable: true });
  const server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  try {
    const { ErrorFallback } = await server.ssrLoadModule('/src/components/ErrorFallback.tsx') as { ErrorFallback: ComponentType<FallbackProps> };
    const cache = createCache();
    const screen = createElement(ErrorFallback, { error: new Error('chunk is gone'), resetErrorBoundary: () => {} });
    const html = renderToStaticMarkup(createElement(StyleProvider, { cache }, screen));
    return { html, css: extractStyle(cache, { plain: true }) };
  } finally {
    await server.close();
  }
}

function colorOf(css: string, part: string): string {
  const variable = new RegExp(`\\.${part}\\{(?:[^}]*;)?color:var\\((--[\\w-]+)\\)`).exec(css)?.[1];
  const color = new RegExp(`${variable}:([^;}]+)`).exec(css)?.[1];
  assert.ok(color, `no colour for .${part}`);
  return color;
}

for (const [id, { palette }] of Object.entries(themes)) {
  test(`${id}: the title and the message of the error screen reach 4.5:1`, async () => {
    const { html, css } = await renderFallback(id);
    assert.match(html, /chunk is gone/);
    for (const part of ['ant-result-title', 'ant-result-subtitle']) {
      const color = colorOf(css, part);
      const ratio = contrastRatio(color, palette.colorBgLayout);
      assert.ok(ratio >= 4.5, `.${part} ${color} on ${palette.colorBgLayout}: ${ratio.toFixed(2)}`);
    }
  });
}
