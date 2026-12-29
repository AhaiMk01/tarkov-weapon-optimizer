import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FallbackProps } from 'react-error-boundary';
import { createCache, extractStyle, StyleProvider } from '@ant-design/cssinjs';
import { createServer } from 'vite';
import { darkPaletteTokens } from '../../src/theme/darkPalettes';
import { amoledDarkToken } from '../../src/theme/amoledDark';
import { contrastRatio } from '../../src/theme/contrast';

async function renderFallback(): Promise<{ html: string; css: string }> {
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

test('the title and the message of the error screen reach 4.5:1 on every theme', async () => {
  const { html, css } = await renderFallback();
  assert.match(html, /chunk is gone/);
  for (const [theme, { colorBgLayout }] of Object.entries({ ...darkPaletteTokens, amoled: amoledDarkToken })) {
    for (const part of ['ant-result-title', 'ant-result-subtitle']) {
      const color = colorOf(css, part);
      const ratio = contrastRatio(color, colorBgLayout as string);
      assert.ok(ratio >= 4.5, `.${part} ${color} on ${theme} ${colorBgLayout}: ${ratio.toFixed(2)}`);
    }
  }
});
