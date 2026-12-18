// v40 (SPEC v40 rule 1): the catalog list, loaded on demand (its own chunk), and the URLs of an entry's maps. URLs are
// only ever built from the list: a save gives only an id.

export interface CatalogEntry {
  id: string
  name: string
  categories: string[]
  tags: string[]
  /** metres one copy covers, [x, y] */
  size: [number, number]
  /** the 1k colour map's exact mean, linear */
  mean: [number, number, number]
  /** colour, normal (GL), roughness: paths under FILE_BASE */
  files: [string, string, string]
}

export const FILE_BASE = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'
const THUMB_BASE = 'https://cdn.polyhaven.com/asset_img/thumbs/'

let entries: ReadonlyMap<string, CatalogEntry> | null = null
let loading: Promise<ReadonlyMap<string, CatalogEntry>> | null = null
const listeners = new Set<() => void>()

/** The list, loading it the first time (rule 1: the first time the panel opens or a textured house is drawn). */
export function loadCatalog(): Promise<ReadonlyMap<string, CatalogEntry>> {
  loading ??= import('./catalog.json').then(
    (module) => {
      entries = new Map((module.default as CatalogEntry[]).map((entry) => [entry.id, entry]))
      for (const listener of listeners) listener()
      return entries
    },
    (error: unknown) => {
      // Asked again next time (a chunk that failed to load, offline).
      loading = null
      throw error
    },
  )
  return loading
}

/** The list once it is here, else null. */
export const catalogEntries = (): ReadonlyMap<string, CatalogEntry> | null => entries

/** An id's entry, or null when the list is not here yet or does not hold it. */
export const catalogEntry = (id: string): CatalogEntry | null => entries?.get(id) ?? null

/** Called once the list arrives; returns the unsubscribe. */
export function onCatalogLoaded(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The entry's three map URLs: colour, normal, roughness. */
export const mapUrls = (entry: CatalogEntry): [string, string, string] => entry.files.map((file) => FILE_BASE + file) as [string, string, string]

/** The small picture the panel shows: the texture's slug (a colour version shows its texture's). */
export const thumbUrl = (id: string): string => `${THUMB_BASE}${encodeURIComponent(id.split(':')[0])}.png?width=128&height=128&quality=70&format=webp`
