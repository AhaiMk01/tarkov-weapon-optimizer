import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { WIKI_TERMS, wikipediaUrl } from '../../src/components/methodology/wikipedia';

const LOCALES = new URL('../../public/locales/', import.meta.url);
const LANGUAGES = readdirSync(LOCALES).map(file => file.replace('.json', ''));
const methodologyOf = (lang: string): string => JSON.stringify(JSON.parse(readFileSync(new URL(`${lang}.json`, LOCALES), 'utf8')).methodology);

test('every Wikipedia link is an https article URL of the asked language or of the English site', () => {
  for (const lang of LANGUAGES) {
    for (const term of WIKI_TERMS) {
      const url = new URL(wikipediaUrl(term, lang));
      assert.equal(url.protocol, 'https:');
      assert.ok([`${lang}.wikipedia.org`, 'en.wikipedia.org'].includes(url.hostname), `${lang} ${term}: ${url}`);
      assert.match(url.pathname, /^\/wiki\/[^/\s]+$/);
    }
  }
  assert.equal(wikipediaUrl('dp', 'zh'), 'https://zh.wikipedia.org/wiki/%E5%8A%A8%E6%80%81%E8%A7%84%E5%88%92');
  assert.equal(wikipediaUrl('mip', 'tr'), 'https://en.wikipedia.org/wiki/Integer_programming');
});

test('every language links each technical term exactly once', () => {
  for (const lang of LANGUAGES) {
    const opened = [...methodologyOf(lang).matchAll(/<(\w+)>[^<]+<\/\1>/g)].map(m => m[1]);
    assert.deepEqual(opened.sort(), [...WIKI_TERMS].sort(), lang);
  }
});
