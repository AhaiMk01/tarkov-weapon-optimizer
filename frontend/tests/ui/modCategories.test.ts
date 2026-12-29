import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categorizeMods, isWithinCategory, type ModCategoryNode } from '../../src/components/common/modCategories.ts';

const ROOT = '武器零件&配件';
const chain = (...rootFirst: string[]) => rootFirst.toReversed();
const mod = (id: string, handbook_categories: string[], category = '') => ({ id, handbook_categories, category });

const MODS = [
  mod('grip1', chain(ROOT, '功能模块', '前握把')),
  mod('grip2', chain(ROOT, '功能模块', '前握把')),
  mod('grip3', chain(ROOT, '功能模块', '前握把')),
  mod('bipod', chain(ROOT, '功能模块', '脚架')),
  mod('sight', chain(ROOT, '功能模块', '瞄具')),
  mod('irons', chain(ROOT, '功能模块', '瞄具', '机械瞄具')),
  mod('barrel', chain(ROOT, '基础部件', '枪管')),
];

const outline = (nodes: readonly ModCategoryNode[]): unknown[] => nodes.map(n => [n.path.at(-1), n.count, ...(n.children.length ? [outline(n.children)] : [])]);
const selected = (mods: typeof MODS, path: string[]) => {
  const { tree, keyOf } = categorizeMods(mods, '其他');
  const find = (nodes: readonly ModCategoryNode[], [name, ...rest]: string[]): ModCategoryNode => {
    const node = nodes.find(n => n.path.at(-1) === name)!;
    return rest.length ? find(node.children, rest) : node;
  };
  const { key } = find(tree, path);
  return mods.filter(m => isWithinCategory(keyOf.get(m.id)!, key)).map(m => m.id);
};

test('the tree follows the game chain, counts whole subtrees and puts the larger branch first', () => {
  assert.deepEqual(outline(categorizeMods(MODS, '其他').tree), [
    [ROOT, 7, [
      ['功能模块', 6, [['前握把', 3], ['瞄具', 2, [['机械瞄具', 1]]], ['脚架', 1]]],
      ['基础部件', 1, [['枪管', 1]]],
    ]],
  ]);
});

test('a parent selects every descendant and its own parts, a leaf only itself', () => {
  assert.deepEqual(selected(MODS, [ROOT]), MODS.map(m => m.id));
  assert.deepEqual(selected(MODS, [ROOT, '功能模块']), ['grip1', 'grip2', 'grip3', 'bipod', 'sight', 'irons']);
  assert.deepEqual(selected(MODS, [ROOT, '功能模块', '瞄具']), ['sight', 'irons']);
  assert.deepEqual(selected(MODS, [ROOT, '功能模块', '前握把']), ['grip1', 'grip2', 'grip3']);
});

test('a category whose name starts with the name of another one is not part of it', () => {
  const mods = [mod('a', chain(ROOT, 'Sights')), mod('b', chain(ROOT, 'Sights & scopes'))];
  assert.deepEqual(selected(mods, [ROOT, 'Sights']), ['a']);
});

test('a chain the source cut short joins the branch the other parts show', () => {
  const mods = [mod('stock', chain(ROOT, '装备配件', '枪托&框架')), mod('short', chain('装备配件', '枪托&框架'))];
  assert.deepEqual(outline(categorizeMods(mods, '其他').tree), [[ROOT, 2, [['装备配件', 2, [['枪托&框架', 2]]]]]]);
});

test('a child with the name of its parent keeps its own node', () => {
  const mods = [mod('a', chain(ROOT, '照準器')), mod('b', chain(ROOT, '照準器', '照準器'))];
  assert.deepEqual(outline(categorizeMods(mods, '其他').tree), [[ROOT, 2, [['照準器', 2, [['照準器', 1]]]]]]);
  assert.deepEqual(selected(mods, [ROOT, '照準器', '照準器']), ['b']);
});

test('a part without a handbook chain falls back to its own category, then to the group for the rest', () => {
  const mods = [mod('plain', [], 'Weapon mod > Pouch'), mod('plain2', [], 'Weapon mod > Pouch'), mod('nothing', [])];
  assert.deepEqual(outline(categorizeMods(mods, '其他').tree), [['Pouch', 2], ['其他', 1]]);
  assert.deepEqual(selected(mods, ['Pouch']), ['plain', 'plain2']);
});

test('no parts, no tree', () => {
  assert.deepEqual(categorizeMods([], '其他').tree, []);
});
