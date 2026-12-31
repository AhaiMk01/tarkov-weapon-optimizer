import type { ModCategories, ModCategoryNode } from './modCategories'

export interface ModSection<M> {
  key: string
  name: string
  count: number
  ownMods: M[]
  children: ModSection<M>[]
}

const onlyWrapsOthers = ({ count, children }: ModCategoryNode): boolean =>
  children.length > 0 && children.reduce((sum, child) => sum + child.count, 0) === count

export function modSections<M extends { id: string }>({ tree, keyOf }: ModCategories, shown: readonly M[]): ModSection<M>[] {
  const byCategory = new Map<string | undefined, M[]>()
  for (const mod of shown) {
    const key = keyOf.get(mod.id)
    const mods = byCategory.get(key)
    if (mods) mods.push(mod)
    else byCategory.set(key, [mod])
  }
  const toSections = (nodes: readonly ModCategoryNode[]): ModSection<M>[] => nodes.flatMap(({ key, path, children: below }) => {
    const ownMods = byCategory.get(key) ?? []
    const children = toSections(below)
    const count = children.reduce((sum, child) => sum + child.count, ownMods.length)
    return count > 0 ? [{ key, name: path[path.length - 1], count, ownMods, children }] : []
  })
  return toSections(tree.flatMap(root => (onlyWrapsOthers(root) ? root.children : [root])))
}

export const sectionKeys = <M>(sections: readonly ModSection<M>[]): string[] =>
  sections.flatMap(({ key, children }) => [key, ...sectionKeys(children)])

export const countIn = <M extends { id: string }>({ ownMods, children }: ModSection<M>, ids: Pick<ReadonlySet<string>, 'has'>): number =>
  children.reduce((sum, child) => sum + countIn(child, ids), ownMods.filter(mod => ids.has(mod.id)).length)

export interface CollapseState {
  filter: string
  unfiltered: ReadonlySet<string>
  filtered: ReadonlySet<string>
}

const NONE: ReadonlySet<string> = new Set()

export const ALL_OPEN: CollapseState = { filter: '', unfiltered: NONE, filtered: NONE }

export const underFilter = (state: CollapseState, filter: string): CollapseState =>
  filter === state.filter ? state : { ...state, filter, filtered: NONE }

export const collapsedKeys = ({ filter, unfiltered, filtered }: CollapseState): ReadonlySet<string> => (filter ? filtered : unfiltered)

export const withCollapsed = (state: CollapseState, keys: ReadonlySet<string>): CollapseState =>
  ({ ...state, [state.filter ? 'filtered' : 'unfiltered']: keys })
