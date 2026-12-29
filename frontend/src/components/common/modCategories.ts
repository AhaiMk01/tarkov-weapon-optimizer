import type { ModInfo } from '../../api/client'

type CategorizedMod = Pick<ModInfo, 'id' | 'category' | 'handbook_categories'>

export interface ModCategoryNode {
  key: string
  path: readonly string[]
  count: number
  children: ModCategoryNode[]
}

export interface ModCategories {
  tree: ModCategoryNode[]
  keyOf: ReadonlyMap<string, string>
  pathOf: ReadonlyMap<string, readonly string[]>
}

const SEPARATOR = ' > '

export const categoryLabel = (path: readonly string[]): string => path.join(SEPARATOR)

export const isWithinCategory = (key: string, ancestor: string): boolean =>
  key === ancestor || key.startsWith(ancestor + SEPARATOR)

const sortBySize = (nodes: ModCategoryNode[]): void => {
  nodes.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
  for (const node of nodes) sortBySize(node.children)
}

/** tarkov.dev lists a part's categories from its own up to the root. */
export function categorizeMods(mods: readonly CategorizedMod[], otherLabel: string): ModCategories {
  const parentOf = new Map<string, string>()
  for (const { handbook_categories: chain } of mods) {
    chain.forEach((name, i) => {
      if (i + 1 < chain.length) parentOf.set(name, chain[i + 1])
    })
  }

  const tree: ModCategoryNode[] = []
  const nodes = new Map<string, ModCategoryNode>()
  const keyOf = new Map<string, string>()
  for (const mod of mods) {
    const path = mod.handbook_categories.toReversed()
    if (path.length === 0) path.push(mod.category.split(SEPARATOR).pop() || otherLabel)
    // tarkov.dev leaves the root out of a few chains.
    for (let parent = parentOf.get(path[0]); parent && !path.includes(parent); parent = parentOf.get(parent)) path.unshift(parent)

    let siblings = tree
    path.forEach((_, depth) => {
      const nodePath = path.slice(0, depth + 1)
      const key = categoryLabel(nodePath)
      let node = nodes.get(key)
      if (!node) {
        node = { key, path: nodePath, count: 0, children: [] }
        nodes.set(key, node)
        siblings.push(node)
      }
      node.count += 1
      siblings = node.children
    })
    keyOf.set(mod.id, categoryLabel(path))
  }
  sortBySize(tree)
  return { tree, keyOf, pathOf: new Map([...nodes].map(([key, node]) => [key, node.path])) }
}
