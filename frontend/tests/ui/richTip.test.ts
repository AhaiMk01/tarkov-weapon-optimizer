import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer, type ViteDevServer } from 'vite';

const LOCALES = new URL('../../public/locales/', import.meta.url);
const locales = readdirSync(LOCALES).map(file => ({ lang: file.replace('.json', ''), text: JSON.parse(readFileSync(new URL(file, LOCALES), 'utf8')) }));

let server: ViteDevServer;
let render: (heading: string | undefined, text: string) => string;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { RichTip } = await server.ssrLoadModule('/src/components/common/RichTip.tsx') as { RichTip: ComponentType<{ heading?: string; children: string }> };
  render = (heading, children) => renderToStaticMarkup(createElement(RichTip, { heading, children }));
});
after(() => server.close());

const formulasOf = (html: string) => [...html.matchAll(/<code[^>]*>(.*?)<\/code>/g)].flatMap(m => [...m[1].matchAll(/<span>(.*?)<\/span>/g)].map(line => line[1]));
const proseOf = (html: string) => [...html.matchAll(/<p>(.*?)<\/p>/g)].map(m => m[1]);

test('a tooltip text shows each line as a paragraph and each formula apart from the prose', () => {
  const html = render('Title', 'Before.\n`a = b\nc = d`\nAfter.');
  assert.match(html, /Title/);
  assert.deepEqual(proseOf(html), ['Before.', 'After.']);
  assert.deepEqual(formulasOf(html), ['a = b', 'c = d']);
});

test('a plain sentence is one paragraph with no formula', () => {
  const html = render(undefined, 'Just text.');
  assert.deepEqual(proseOf(html), ['Just text.']);
  assert.deepEqual(formulasOf(html), []);
});

test('every language shows the same TrueErgo and overswing formulas, and none is left in the prose', () => {
  for (const { lang, text } of locales) {
    const ted = render(undefined, text.optimize.true_ergo_tooltip);
    const [e, delta, ...rest] = formulasOf(ted);
    assert.match(e, /^E = clamp\(clamp\([^,()]+, 0, 100\) × \(1\+b\), 0, 100\)$/, lang);
    assert.equal(delta, 'TED = E − max(0, 100 − 300/W)', lang);
    assert.deepEqual(rest, [], lang);
    assert.doesNotMatch(proseOf(ted).join(' '), /clamp|max\(/, lang);
    assert.deepEqual(formulasOf(render(undefined, text.constraints.prevent_overswing_tooltip)), ['W × (1 − E/100) ≤ 3 ⇔ TED ≥ 0'], lang);
  }
});
