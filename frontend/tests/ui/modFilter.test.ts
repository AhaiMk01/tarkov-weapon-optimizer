import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { Plugin, ViteDevServer } from 'vite';

const openSections: Plugin = {
  name: 'open-sections',
  enforce: 'pre',
  transform: (code, id) => (id.endsWith('/common/Section.tsx') ? code.replace('defaultOpen = false', 'defaultOpen = true') : undefined),
};

let server: ViteDevServer;
let ModFilter: ComponentType<Record<string, unknown>>;
before(async () => {
  server = await createServer({ plugins: [openSections], server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ ModFilter } = await server.ssrLoadModule('/src/components/common/ModFilter.tsx') as { ModFilter: ComponentType<Record<string, unknown>> });
});
after(() => server.close());

const PART = { id: 'upper', name: 'M4A1 upper receiver', category: 'Receiver', handbook_categories: [] };
const tagTexts = (includedModIds: string[], excludedModIds: string[]) => {
  const noop = () => {};
  const html = renderToStaticMarkup(createElement(ModFilter, {
    availableMods: [PART], loadingMods: false, modCategoryOptions: [], includedCategories: [], excludedCategories: [], includedModIds, excludedModIds, categorySearch: '', modSearch: '',
    onIncludedCategoriesChange: noop, onExcludedCategoriesChange: noop, onIncludedModIdsChange: noop, onExcludedModIdsChange: noop, onToggleModInclude: noop,
    onToggleModExclude: noop, onCategorySearchChange: noop, onModSearchChange: noop,
  }));
  return html.split('<span class="ant-tag ').slice(1).map(tag => /<button[^>]*aria-label="[^"]*: [^"]*"[^>]*>([^<]*)<\/button>/.exec(tag)?.[1]);
};

test('a required or banned part shows its name, or its id while the name is not known', () => {
  assert.deepEqual(tagTexts(['upper'], []), ['M4A1 upper receiver']);
  assert.deepEqual(tagTexts(['foreign-lock'], ['foreign-ban']), ['foreign-lock', 'foreign-ban']);
});
