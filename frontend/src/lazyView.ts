export type LazyView = 'explore' | 'changelog' | 'methodology'

const REOPEN_KEY = 'reopenView'

interface Page {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  reload: () => void
}

/**
 * Every deploy replaces the hashed files of the site, so a tab opened before it asks for files that are gone. Such a page reloads onto the new
 * release and opens the view there. A view that cannot load right after that reload fails, so the page never reloads in a loop.
 */
export function createViewLoader({ storage, reload }: Page) {
  const stored = storage.getItem(REOPEN_KEY)
  storage.removeItem(REOPEN_KEY)
  const reopened: LazyView | null = stored === 'explore' || stored === 'changelog' || stored === 'methodology' ? stored : null
  return {
    reopened,
    load: <T>(view: LazyView, importView: () => Promise<T>): Promise<T> =>
      importView().catch((error: unknown) => {
        if (reopened === view) throw error
        storage.setItem(REOPEN_KEY, view)
        reload()
        return new Promise<never>(() => {})
      }),
  }
}
