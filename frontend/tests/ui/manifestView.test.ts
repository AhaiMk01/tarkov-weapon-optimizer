import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MANIFEST_VIEWS, readManifestView, storeManifestView } from '../../src/components/common/manifestView';

const storageOf = (entries: Record<string, string>) => {
  const map = new Map(Object.entries(entries));
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
};

test('a chosen view is remembered', () => {
  for (const view of MANIFEST_VIEWS) {
    const storage = storageOf({ manifestTreeView: 'true' });
    storeManifestView(storage, view);
    assert.equal(readManifestView(storage), view);
  }
});

test('the removed Compact view, junk and an empty storage open Detailed', () => {
  const cases: Record<string, string>[] = [{ viewMode: 'compact' }, { viewMode: 'compact', manifestTreeView: 'false' }, { viewMode: 'nonsense' }, {}];
  for (const stored of cases) {
    assert.equal(readManifestView(storageOf(stored)), 'detailed', JSON.stringify(stored));
  }
});

test('the old Tree switch opens Tree, except over Table', () => {
  assert.equal(readManifestView(storageOf({ viewMode: 'detailed', manifestTreeView: 'true' })), 'tree');
  assert.equal(readManifestView(storageOf({ viewMode: 'compact', manifestTreeView: 'true' })), 'tree');
  assert.equal(readManifestView(storageOf({ viewMode: 'table', manifestTreeView: 'true' })), 'table');
});
