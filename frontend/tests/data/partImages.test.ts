import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { OptimizeResponse } from '../../src/api/client';
import { buildCompatibilityMap } from '../../src/solver/compatibilityMap';
import { buildItemLookup } from '../../src/solver/dataService';
import { fetchAllDataFromJsonApi } from '../../src/solver/jsonApiAdapter';
import { solve } from '../../src/solver/solver';
import { docsOf, rawItem, rawSlots, traderOffer, withStubbedJsonApi } from './syntheticWorld';

const url = (id: string, kind: string) => `https://assets.tarkov.dev/${id}-${kind}.webp`;
const imagesOf = (id: string) => ({
  iconLink: url(id, 'icon'), image512pxLink: url(id, '512'), inspectImageLink: url(id, 'image'), baseImageLink: url(id, 'base-image'),
});

async function solvedBuild(partImages: Record<string, unknown>): Promise<OptimizeResponse> {
  const docs = docsOf({
    items: [
      rawItem('gun', { ...imagesOf('gun'), types: ['gun'], buyFromTrader: [traderOffer(1000)], properties: { propertiesType: 'ItemPropertiesWeapon', ergonomics: 50, slots: rawSlots([{ id: 's', allowed: ['part'] }]) } }),
      rawItem('part', { types: ['mods'], ergonomicsModifier: 5, buyFromTrader: [traderOffer(100)], ...partImages }),
    ],
  });
  const { guns, mods } = await withStubbedJsonApi(docs, () => fetchAllDataFromJsonApi('en', 'regular'));
  const itemLookup = buildItemLookup(guns, mods);
  const response = await solve({
    weaponId: 'gun', itemLookup, compatibilityMap: buildCompatibilityMap('gun', itemLookup),
    ergoWeight: 1, recoilWeight: 0, priceWeight: 0, fleaAvailable: true, preciseMode: true,
  });
  assert.deepEqual(response.selected_items.map(item => item.id), ['part'], response.reason ?? undefined);
  return response;
}

test('a part shows its icon tile as the thumbnail, the 512px render as the enlarged preview, and keeps its translated short name', async () => {
  const [part] = (await solvedBuild(imagesOf('part'))).selected_items;
  assert.equal(part.icon, url('part', 'icon'));
  assert.equal(part.image_large, url('part', '512'));
  assert.equal(part.short_name, 'EN short part');
  assert.equal(part.cutout, url('part', 'base-image'));
});

test('a part without an icon falls back to the 512px render, then to the base image', async () => {
  const [noIcon] = (await solvedBuild({ ...imagesOf('part'), iconLink: null })).selected_items;
  assert.equal(noIcon.icon, url('part', '512'));
  assert.equal(noIcon.image_large, url('part', '512'));
  const [noCutout] = (await solvedBuild({ ...imagesOf('part'), baseImageLink: null })).selected_items;
  assert.equal(noCutout.cutout, undefined);
  const [baseOnly] = (await solvedBuild({ baseImageLink: url('part', 'base-image') })).selected_items;
  assert.equal(baseOnly.icon, url('part', 'base-image'));
});

test('the naked base gun shows its icon tile as the thumbnail and the 512px render as the enlarged preview', async () => {
  const { selected_preset: base } = await solvedBuild(imagesOf('part'));
  assert.equal(base?.id, 'gun');
  assert.equal(base?.icon, url('gun', 'icon'));
  assert.equal(base?.image_large, url('gun', '512'));
  assert.equal(base?.cutout, url('gun', 'base-image'));
});
