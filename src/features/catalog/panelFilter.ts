// v40 (SPEC v40 rule 8): what the "Poly Haven textures" panel (TexturePanel.tsx) shows, apart from how: its category chips, the one it
// opens on for a part, and the search (every word in the name or the tags, any case).
import type { FinishFamily } from '../../core/finishes'
import type { CatalogEntry } from './catalogList'

/** the chip of every texture, and of those the house uses */
export const ALL = 'all'
export const USED = 'used'

export interface Chip {
  key: string
  label: string
  count: number
}

/** A chip's label: a category as Poly Haven names it, with a capital. */
export function chipLabel(key: string): string {
  if (key === ALL) return 'All'
  if (key === USED) return 'Used in this house'
  return key.charAt(0).toUpperCase() + key.slice(1)
}

/** "Used in this house" first when the house uses any listed id, then All, then the categories by count (ties by name). */
export function chipsFor(entries: readonly CatalogEntry[], usedIds: readonly string[]): Chip[] {
  const counts = new Map<string, number>()
  for (const entry of entries) for (const category of entry.categories) counts.set(category, (counts.get(category) ?? 0) + 1)
  const categories = [...counts].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : a > b ? 1 : 0))
  const listed = new Set(entries.map((entry) => entry.id))
  const used = new Set(usedIds.filter((id) => listed.has(id))).size
  return [
    ...(used > 0 ? [{ key: USED, label: chipLabel(USED), count: used }] : []),
    { key: ALL, label: chipLabel(ALL), count: entries.length },
    ...categories.map(([key, count]) => ({ key, label: chipLabel(key), count })),
  ]
}

const OWN: Partial<Record<FinishFamily, string>> = { wall: 'wall', floor: 'floor', roof: 'roofing' }

/**
 * The chip the panel opens on for a part of this family: its own category when the list has it, else All. v41: for the
 * brush (no family), "Used in this house" when the house uses any, else All.
 */
export function openingChip(family: FinishFamily | null, chips: readonly Chip[]): string {
  if (family === null) return chips.some((chip) => chip.key === USED) ? USED : ALL
  const own = OWN[family]
  return own && chips.some((chip) => chip.key === own) ? own : ALL
}

/** Whether every word of the query is in the entry's name or one of its tags, any case. */
export function matches(entry: CatalogEntry, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const name = entry.name.toLowerCase()
  const tags = entry.tags.map((tag) => tag.toLowerCase())
  return words.every((word) => name.includes(word) || tags.some((tag) => tag.includes(word)))
}

/** The textures of a chip that match the query, in list order. */
export function shownEntries(entries: readonly CatalogEntry[], chip: string, query: string, usedIds: readonly string[]): CatalogEntry[] {
  const used = chip === USED ? new Set(usedIds) : null
  return entries.filter((entry) => (chip === ALL ? true : used ? used.has(entry.id) : entry.categories.includes(chip)) && matches(entry, query))
}
