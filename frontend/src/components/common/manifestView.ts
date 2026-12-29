export const MANIFEST_VIEWS = ['detailed', 'tree', 'table'] as const
export type ManifestView = (typeof MANIFEST_VIEWS)[number]

const VIEW_KEY = 'viewMode'
const TREE_LEGACY_KEY = 'manifestTreeView'

export function readManifestView(storage: Pick<Storage, 'getItem'>): ManifestView {
  const stored = storage.getItem(VIEW_KEY)
  if (stored !== 'table' && storage.getItem(TREE_LEGACY_KEY) === 'true') return 'tree'
  return MANIFEST_VIEWS.find(view => view === stored) ?? 'detailed'
}

export function storeManifestView(storage: Pick<Storage, 'setItem' | 'removeItem'>, view: ManifestView): void {
  storage.setItem(VIEW_KEY, view)
  storage.removeItem(TREE_LEGACY_KEY)
}
