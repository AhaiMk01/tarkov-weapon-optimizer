import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildItemLookup } from '../../src/solver/dataService';
import { fetchAllDataFromJsonApi } from '../../src/solver/jsonApiAdapter';
import { preparePhysicalWeapon, prepareSubproblemDomain } from '../../src/solver/physical';
import { docsOf, rawBarter, rawItem, rawSlots, traderOffer, withStubbedJsonApi } from './syntheticWorld';

const DOGTAGS: [lang: string, slug: string, name: string][] = [
  ['en', 'dogtag-usec', 'USEC dogtag'],
  ['zh', 'dogtag', '狗牌'],
  ['zh', 'dogtag-bear', 'BEAR 狗牌'],
  ['zh', 'bd-dogtag-ferrum', 'BD 狗牌 •| 铁灰'],
  ['ru', 'dogtag-bear', 'Жетон BEAR'],
  ['ja', 'dogtag-usec', 'USEC ドッグタグ'],
];

async function legalSources(lang: string, ingredient: { slug: string; name: string }, barterExcludeDogtags: boolean): Promise<string[]> {
  const docs = docsOf({
    items: [
      rawItem('gun', { types: ['gun'], properties: { slots: rawSlots([{ id: 's', allowed: ['rail'] }]), presets: [] } }),
      rawItem('rail', { types: ['mods'], buyFromTrader: [traderOffer(500)] }),
      rawItem('ingredient', { types: ['barter'], normalizedName: ingredient.slug }),
    ],
    barters: [rawBarter('rail', 1, [{ item: 'ingredient', count: 2 }])],
  });
  const localized = { [`items_${lang}`]: { ...docs.items_en as object, 'ingredient Name': ingredient.name }, [`traders_${lang}`]: docs.traders_en };
  const { guns, mods } = await withStubbedJsonApi({ ...docs, ...localized }, () => fetchAllDataFromJsonApi(lang, 'regular'));
  const lookup = buildItemLookup(guns, mods);
  const blueprint = preparePhysicalWeapon(lookup, 'gun');
  const domain = prepareSubproblemDomain(blueprint, lookup, { barterAvailable: true, barterExcludeDogtags });
  return domain.templates[blueprint.templateIndexOf('rail')].standaloneLots.map(lot => lot.source);
}

for (const [lang, slug, name] of DOGTAGS) {
  test(`${lang}: a barter for "${name}" is excluded with the dogtag barters, and offered without the exclusion`, async () => {
    assert.deepEqual(await legalSources(lang, { slug, name }, true), ['prapor']);
    assert.deepEqual(await legalSources(lang, { slug, name }, false), ['barter:prapor', 'prapor']);
  });
}

for (const [lang, slug, name] of [['en', 'silver-badge', 'Silver Badge'], ['zh', 'silver-badge', '银徽章'], ['ru', 'silver-badge', 'Серебряный жетон']]) {
  test(`${lang}: a barter for "${name}" stays when dogtag barters are excluded`, async () => {
    assert.deepEqual(await legalSources(lang, { slug, name }, true), ['barter:prapor', 'prapor']);
  });
}

for (const [name, needsDogtag] of [['Dogtag BEAR', true], ['Silver Badge', undefined]] as const) {
  test(`a payload without normalizedName, such as the pinned snapshot, is judged by the ingredient name "${name}"`, () => {
    const lookup = buildItemLookup([], [{
      id: 'rail',
      name: 'Rail',
      bartersFor: [{ trader: { name: 'Prapor', normalizedName: 'prapor' }, level: 1, requiredItems: [{ item: { id: 'i', name, basePrice: 10 }, count: 2 }] }],
    }]);
    assert.equal((lookup.rail.stats as { offers: { requires_dogtag?: boolean }[] }).offers[0].requires_dogtag, needsDogtag);
  });
}
