import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import type { ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { Plugin, ViteDevServer } from 'vite';
import { inlineModal } from '../support/inlineModal';

const openSections: Plugin = {
  name: 'open-sections',
  enforce: 'pre',
  transform: (code, id) => (id.endsWith('/common/Section.tsx') ? code.replace('defaultOpen = false', 'defaultOpen = true') : undefined),
};

let server: ViteDevServer;
let ModFilter: ComponentType<Record<string, unknown>>;
let PartOption: ComponentType<Record<string, unknown>>;
before(async () => {
  server = await createServer({ plugins: [openSections, inlineModal], server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  ({ ModFilter } = await server.ssrLoadModule('/src/components/common/ModFilter.tsx') as { ModFilter: ComponentType<Record<string, unknown>> });
  ({ PartOption } = await server.ssrLoadModule('/src/components/common/PartOption.tsx') as { PartOption: ComponentType<Record<string, unknown>> });
});
after(() => server.close());

const PART = { id: 'upper', name: 'M4A1 upper receiver', category: 'Receiver', handbook_categories: [] };
const render = (props: Record<string, unknown>) => {
  const noop = () => {};
  return renderToStaticMarkup(createElement(ModFilter, {
    availableMods: [PART], loadingMods: false, modCategoryOptions: [], includedCategories: [], excludedCategories: [], includedModIds: [], excludedModIds: [], ownedModIds: [], unsoldIds: new Set(), categorySearch: '', modSearch: '',
    onIncludedCategoriesChange: noop, onExcludedCategoriesChange: noop, onIncludedModIdsChange: noop, onExcludedModIdsChange: noop, onToggleModInclude: noop,
    onToggleModExclude: noop, onOwnedModIdsChange: noop, onToggleModOwned: noop, onCategorySearchChange: noop, onModSearchChange: noop, ...props,
  }));
};
const tagTexts = (includedModIds: string[], excludedModIds: string[]) => {
  const [html] = render({ includedModIds, excludedModIds }).split('data-gallery');
  return html.split('<span class="ant-tag ').slice(1).map(tag => /<button[^>]*aria-label="[^"]*: [^"]*"[^>]*>([^<]*)<\/button>/.exec(tag)?.[1]);
};

test('a required or banned part shows its name, or its id while the name is not known', () => {
  assert.deepEqual(tagTexts(['upper'], []), ['M4A1 upper receiver']);
  assert.deepEqual(tagTexts(['foreign-lock'], ['foreign-ban']), ['foreign-lock', 'foreign-ban']);
});

test('a required part nobody sells offers "I have this", until it is owned or on sale', () => {
  const offers = (props: Record<string, unknown>) => render({ includedModIds: ['upper'], ...props }).includes('aria-label="gallery.mod_own: M4A1 upper receiver"');
  assert.equal(offers({ unsoldIds: new Set(['upper']) }), true);
  assert.equal(offers({ unsoldIds: new Set(['upper']), ownedModIds: ['upper'] }), false);
  assert.equal(offers({}), false);
  assert.equal(offers({ unsoldIds: new Set(['upper']), includedModIds: [] }), false);
});

test('an owned part is listed with its number of copies, a lock that shows whether it is required, and a way to remove it', () => {
  const lock = (html: string) => /aria-label="ui\.lock_action_tooltip_(?:add|remove): M4A1 upper receiver" aria-pressed="(\w+)"/.exec(html)?.[1];
  const owned = render({ ownedModIds: ['upper', 'upper'] });
  assert.equal(/<input[^>]*sidebar\.owned_copies: M4A1 upper receiver[^>]*>/.exec(owned)?.[0].includes('value="2"'), true);
  assert.equal(lock(owned), 'false');
  assert.equal(lock(render({ ownedModIds: ['upper'], includedModIds: ['upper'] })), 'true');
  assert.match(owned, /aria-label="gallery\.mod_disown: M4A1 upper receiver"/);
  assert.doesNotMatch(render({}), /sidebar\.owned_parts/);
});

test('an owned part that conflicts with a required one cannot be required from its row, like in the gallery and the search', () => {
  const other = { id: 'other', name: 'ADAR upper receiver', category: 'Receiver', handbook_categories: [] };
  const lockOf = (props: Record<string, unknown>) =>
    /<button[^>]*aria-label="ui\.lock_action_tooltip_add: M4A1 upper receiver"[^>]*>/.exec(render({ availableMods: [PART, other], ownedModIds: ['upper'], includedModIds: ['other'], ...props }))![0];
  assert.match(lockOf({ modCompat: { conflicts: { other: ['upper'] }, slots_by_item: {} } }), /aria-disabled="true"/);
  assert.match(lockOf({ modCompat: { conflicts: {}, slots_by_item: { upper: ['receiver'], other: ['receiver'] } } }), /aria-disabled="true"/, 'they need the same slot');
  assert.doesNotMatch(lockOf({ modCompat: { conflicts: {}, slots_by_item: {} } }), /aria-disabled/);
});

test('a part the player owns and cannot buy says both, on its card and in the search', () => {
  const says = (html: string) => ['gallery.owned_count', 'gallery.mod_unsold'].map(note => html.includes(`>${note}<`));
  const option = (copies: number, unsold: boolean) =>
    renderToStaticMarkup(createElement(PartOption, { mod: PART, cannotRequire: false, copies, unsold, onOwn: () => {}, onRequire: () => {}, onBan: () => {} }));
  for (const copies of [0, 1]) for (const unsold of [false, true]) {
    const card = render({ ownedModIds: copies ? ['upper'] : [], unsoldIds: new Set(unsold ? ['upper'] : []) });
    assert.deepEqual(says(card), [copies > 0, unsold], 'card');
    assert.deepEqual(says(option(copies, unsold)), [copies > 0, unsold], 'search');
  }
});
