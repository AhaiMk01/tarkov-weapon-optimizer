import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createViewLoader } from '../../src/lazyView';

const missingChunk = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/ExploreResult-old.js'));

function browserTab() {
  const kept = new Map<string, string>();
  const tab = {
    reloads: 0,
    openPage: () => createViewLoader({
      storage: {
        getItem: key => kept.get(key) ?? null,
        setItem: (key, value) => { kept.set(key, value); },
        removeItem: key => { kept.delete(key); },
      },
      reload: () => { tab.reloads += 1; },
    }),
  };
  return tab;
}

const settled = (promise: Promise<unknown>) =>
  Promise.race([promise.then(() => 'loaded', () => 'failed'), new Promise(resolve => setTimeout(resolve, 20, 'waiting'))]);

test('a view that loads neither reloads the page nor reopens on the next one', async () => {
  const tab = browserTab();
  const page = tab.openPage();
  assert.equal(page.reopened, null);
  assert.equal(await page.load('explore', () => Promise.resolve('module')), 'module');
  assert.equal(tab.reloads, 0);
  assert.equal(tab.openPage().reopened, null);
});

test('a view whose chunk is gone reloads the page and opens again there, without an error on the way', async () => {
  const tab = browserTab();
  assert.equal(await settled(tab.openPage().load('explore', missingChunk)), 'waiting');
  assert.equal(tab.reloads, 1);
  const reloaded = tab.openPage();
  assert.equal(reloaded.reopened, 'explore');
  assert.equal(await reloaded.load('explore', () => Promise.resolve('module')), 'module');
  assert.equal(tab.reloads, 1);
});

test('a view that still cannot load after the reload fails instead of reloading forever', async () => {
  const tab = browserTab();
  void tab.openPage().load('explore', missingChunk);
  await settled(Promise.resolve());
  assert.equal(await settled(tab.openPage().load('explore', missingChunk)), 'failed');
  assert.equal(tab.reloads, 1);
  assert.equal(tab.openPage().reopened, null, 'the page after the failure starts on the default view');
});

test('a page that was reloaded for one view can still reload for another', async () => {
  const tab = browserTab();
  void tab.openPage().load('explore', missingChunk);
  await settled(Promise.resolve());
  assert.equal(await settled(tab.openPage().load('changelog', missingChunk)), 'waiting');
  assert.equal(tab.reloads, 2);
  assert.equal(tab.openPage().reopened, 'changelog');
});

test('a value another version left in storage reopens nothing', () => {
  assert.equal(createViewLoader({ storage: { getItem: () => 'settings', setItem: () => {}, removeItem: () => {} }, reload: () => {} }).reopened, null);
});
