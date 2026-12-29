import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { readStoredTheme, storeTheme, themes } from '../../src/theme/themes';

const html = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../index.html'), 'utf8');
const inlineScript = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

function storageOf(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

function installStorage(storage: unknown) {
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
}

function runInlineScript(localStorage: unknown): { theme: string; scheme: string } {
  const painted = { theme: '', scheme: 'dark' };
  runInNewContext(inlineScript, {
    localStorage,
    document: {
      documentElement: { setAttribute: (_: string, value: string) => { painted.theme = value; } },
      querySelector: () => ({ setAttribute: (_: string, value: string) => { painted.scheme = value; } }),
    },
  });
  return painted;
}

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

test('every theme is restored, and the page is painted in it before React loads', () => {
  for (const [id, { scheme }] of Object.entries(themes)) {
    const storage = storageOf({ theme: id });
    installStorage(storage);
    assert.equal(readStoredTheme(), id);
    assert.deepEqual(runInlineScript(storage), { theme: id, scheme });
  }
});

test('nothing stored, a removed theme and an unknown value all give One Dark', () => {
  for (const entries of [{}, { theme: 'light_latte' }, { theme: 'auto' }, { theme: 'toString' }] as Record<string, string>[]) {
    const storage = storageOf(entries);
    installStorage(storage);
    assert.equal(readStoredTheme(), 'dark_onedark');
    assert.deepEqual(runInlineScript(storage), { theme: 'dark_onedark', scheme: 'dark' });
  }
});

test('a choice saved under an old key still counts until a new one is made', () => {
  const storage = storageOf({ themeMode: 'amoled' });
  installStorage(storage);
  assert.equal(readStoredTheme(), 'amoled');
  assert.equal(runInlineScript(storage).theme, 'amoled');
  storeTheme('light_paper');
  assert.equal(readStoredTheme(), 'light_paper');
  assert.equal(storage.getItem('themeMode'), null);
});

test('blocked storage gives One Dark instead of an error', () => {
  installStorage({ getItem: () => { throw new Error('denied'); } });
  assert.equal(readStoredTheme(), 'dark_onedark');
});
