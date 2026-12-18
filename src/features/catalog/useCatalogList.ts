// v40: the catalog list for components, once it is here (null before); it loads on demand (catalogList.ts).
import { useSyncExternalStore } from 'react'
import { catalogEntries, onCatalogLoaded, type CatalogEntry } from './catalogList'

export function useCatalogList(): ReadonlyMap<string, CatalogEntry> | null {
  return useSyncExternalStore(onCatalogLoaded, catalogEntries, catalogEntries)
}
