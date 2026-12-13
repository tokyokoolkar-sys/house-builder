// Several projects in one browser (SPEC v22 22a, rules P1-P3). The house under 'house-builder:doc' is project 1 and
// stays at that key, so an older build still reads it; the others live under 'house-builder:doc:<id>'. A small index
// lists them. Everything here takes the storage as an argument, so tests hand it a fake and two tabs can be two fakes
// of sessionStorage over one localStorage.
import { create } from 'zustand'
import { STORAGE_KEY, UNREADABLE_STORAGE_KEY } from './constants'
import { clipGraphemes } from './graphemes'

export const PROJECTS_KEY = 'house-builder:projects'
/** In sessionStorage: the project this tab has open, so a reload reopens it (P3). */
export const OPEN_PROJECT_KEY = 'house-builder:open-project'
/** Project 1's id. Its key is the old single-house key. */
export const FIRST_PROJECT_ID = 'house'
export const FIRST_PROJECT_NAME = 'My house'
export const PROJECT_NAME_MAX = 80
const PROJECT_KEY_PREFIX = `${STORAGE_KEY}:`
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export interface ProjectRow {
  id: string
  name: string
  key: string
  /** ms since 1970; 0 when not known (a project found by its key alone) */
  changed: number
}

export interface ProjectIndex {
  version: 1
  projects: ProjectRow[]
}

/** localStorage as this module needs it. keys() lists every key; without it only project 1's key can be found. */
export interface ProjectStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
  keys?(): string[]
}

/** The key a project's house is kept under: derived from the id, so an index can never point a project elsewhere. */
export const projectKey = (id: string): string => (id === FIRST_PROJECT_ID ? STORAGE_KEY : PROJECT_KEY_PREFIX + id)

/** Where an unreadable copy of that project's house is kept aside. Project 1 keeps the key it always had. */
export const unreadableKey = (id: string): string => (id === FIRST_PROJECT_ID ? UNREADABLE_STORAGE_KEY : `${UNREADABLE_STORAGE_KEY}:${id}`)

/** The project id a storage key belongs to, or null for any other key. */
function idOfKey(key: string): string | null {
  if (key === STORAGE_KEY) return FIRST_PROJECT_ID
  if (!key.startsWith(PROJECT_KEY_PREFIX)) return null
  const id = key.slice(PROJECT_KEY_PREFIX.length)
  return ID_PATTERN.test(id) && id !== FIRST_PROJECT_ID ? id : null
}

/** A row as stored, or null when any part of it is wrong. */
function readRow(value: unknown): ProjectRow | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, name, key, changed } = value as Record<string, unknown>
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) return null
  if (typeof key !== 'string' || key !== projectKey(id)) return null
  if (typeof name !== 'string' || name.trim() === '') return null
  return { id, name: clipGraphemes(name, PROJECT_NAME_MAX), key, changed: typeof changed === 'number' && Number.isFinite(changed) ? changed : 0 }
}

/** A stored index as an object, or null when it is missing or not a JSON object. */
function parsedIndex(text: string | null): Record<string, unknown> | null {
  if (text === null) return null
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

/** An index a later build wrote (a numeric version above 1), whatever else its shape. */
const isNewer = (value: Record<string, unknown> | null): boolean => typeof value?.version === 'number' && value.version > 1

/** Thrown instead of writing over an index a newer build made: this build would drop what it does not understand. */
export class NewerIndexError extends Error {
  constructor() {
    super('This project list was made by a newer version')
  }
}

/** True when the stored index was made by a newer build, so this one must never write it. */
export function indexIsNewer(storage: ProjectStorage): boolean {
  return isNewer(parsedIndex(storage.getItem(PROJECTS_KEY)))
}

function refuseNewer(storage: ProjectStorage): void {
  if (indexIsNewer(storage)) throw new NewerIndexError()
}

/**
 * The rows of a stored index, or null when it is missing, not JSON or not an index. Bad rows are dropped. An index a
 * newer build made gives the rows this build can read; the rest is ignored (and never written back, see writeIndex).
 */
function storedRows(text: string | null): ProjectRow[] | null {
  const value = parsedIndex(text)
  if (value === null) return null
  const { version, projects } = value
  if ((version !== 1 && !isNewer(value)) || !Array.isArray(projects)) return null
  const rows: ProjectRow[] = []
  for (const item of projects) {
    const row = readRow(item)
    if (row && !rows.some((other) => other.id === row.id)) rows.push(row)
  }
  return rows
}

function storageKeys(storage: ProjectStorage): string[] {
  try {
    return storage.keys?.() ?? []
  } catch {
    return []
  }
}

/**
 * The index (P2). A missing, unreadable or wrong index is rebuilt from the keys present: project 1 when
 * 'house-builder:doc' exists (even when its text cannot be read), then every 'house-builder:doc:<id>'; a house key the
 * index does not list is added to it too. With no project at all, project 1 is listed anyway: its key is written by
 * its first autosave, as before v22.
 * Writes nothing: a rebuilt index is stored by the next change to the list (a save, a new project), so starting up
 * never writes. Reading storage can throw; that is left to the caller.
 */
export function readIndex(storage: ProjectStorage): ProjectIndex {
  const rows = storedRows(storage.getItem(PROJECTS_KEY)) ?? []
  const listed = (id: string) => rows.some((row) => row.id === id)
  if (!listed(FIRST_PROJECT_ID) && storage.getItem(STORAGE_KEY) !== null) rows.unshift(firstRow())
  const found = storageKeys(storage)
    .map(idOfKey)
    .filter((id): id is string => id !== null && id !== FIRST_PROJECT_ID)
    .sort()
  for (const id of found) {
    if (!listed(id)) rows.push({ id, name: `Project ${rows.length + 1}`, key: projectKey(id), changed: 0 })
  }
  if (rows.length === 0) rows.push(firstRow())
  return { version: 1, projects: rows }
}

const firstRow = (): ProjectRow => ({ id: FIRST_PROJECT_ID, name: FIRST_PROJECT_NAME, key: STORAGE_KEY, changed: 0 })

const writeIndex = (storage: ProjectStorage, projects: ProjectRow[]): ProjectIndex => {
  refuseNewer(storage)
  const index: ProjectIndex = { version: 1, projects }
  storage.setItem(PROJECTS_KEY, JSON.stringify(index))
  return index
}

/** The project a tab opens (P3): the one it had open if that still exists, else the one changed last. */
export function startingProject(index: ProjectIndex, sessionId: string | null): ProjectRow {
  const kept = index.projects.find((row) => row.id === sessionId)
  if (kept) return kept
  return index.projects.reduce((best, row) => (row.changed > best.changed ? row : best))
}

/** A name as typed, trimmed and cut to length; null when nothing is left. */
export function cleanName(name: string): string | null {
  const trimmed = clipGraphemes(name.trim(), PROJECT_NAME_MAX)
  return trimmed === '' ? null : trimmed
}

/** An id no project and no stored key uses yet. Throws (as a full storage would) when none is found. */
function freshId(storage: ProjectStorage, index: ProjectIndex): string {
  for (let tries = 0; tries < 50; tries++) {
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    if (!index.projects.some((row) => row.id === id) && storage.getItem(projectKey(id)) === null) return id
  }
  throw new Error('No free project id')
}

/**
 * A new project holding the house text given, listed last. The house is written first and the index after; when
 * either write throws (P6, a full storage), the new key is taken back out and the error is passed on: nothing changed.
 */
export function createProject(storage: ProjectStorage, name: string, text: string, now = Date.now(), after?: string): ProjectRow {
  // Before the house key is written: a list this build may not write gets no new key either.
  refuseNewer(storage)
  const index = readIndex(storage)
  const id = freshId(storage, index)
  const row: ProjectRow = { id, name: cleanName(name) ?? 'Untitled', key: projectKey(id), changed: now }
  storage.setItem(row.key, text)
  try {
    const at = after === undefined ? -1 : index.projects.findIndex((one) => one.id === after)
    const projects = [...index.projects]
    projects.splice(at < 0 ? projects.length : at + 1, 0, row)
    writeIndex(storage, projects)
  } catch (error) {
    try {
      storage.removeItem?.(row.key)
    } catch {
      // Nothing more can be done: the index does not list it, and a later read lists it as found.
    }
    throw error
  }
  return row
}

/** Renames a project; false when it is not listed or the name is empty. Only the index is written. */
export function renameProject(storage: ProjectStorage, id: string, name: string): boolean {
  const clean = cleanName(name)
  const index = readIndex(storage)
  if (clean === null || !index.projects.some((row) => row.id === id)) return false
  writeIndex(
    storage,
    index.projects.map((row) => (row.id === id ? { ...row, name: clean } : row)),
  )
  return true
}

/**
 * A copy of a project's stored house under a new key, listed right after it. `fallback` is the text to copy when the
 * project has no stored house yet (project 1 before its first save). Null when the project is not listed.
 */
export function duplicateProject(storage: ProjectStorage, id: string, fallback: string, now = Date.now()): ProjectRow | null {
  const source = readIndex(storage).projects.find((row) => row.id === id)
  if (!source) return null
  const text = storage.getItem(source.key) ?? fallback
  return createProject(storage, `${source.name} copy`, text, now, id)
}

export type DeleteRefusal = 'last' | 'missing' | 'unconfirmed'

/** Why a delete would be refused, or null when it may go ahead. Checked before anything is switched or written. */
export function deleteRefusal(index: ProjectIndex, id: string, confirmedName?: string): DeleteRefusal | null {
  const row = index.projects.find((one) => one.id === id)
  if (!row) return 'missing'
  if (index.projects.length <= 1) return 'last'
  if (row.key === STORAGE_KEY && confirmedName !== row.name) return 'unconfirmed'
  return null
}

/**
 * Deletes a project: its index row first, then its key. The last project cannot be deleted. Project 1's key, the
 * one an older build reads, is removed only when `confirmedName` is the name the user was shown in the confirm.
 */
export function deleteProject(storage: ProjectStorage, id: string, confirmedName?: string): DeleteRefusal | null {
  const index = readIndex(storage)
  const refused = deleteRefusal(index, id, confirmedName)
  if (refused) return refused
  const row = index.projects.find((one) => one.id === id)!
  writeIndex(
    storage,
    index.projects.filter((one) => one.id !== id),
  )
  storage.removeItem?.(row.key)
  return null
}

/**
 * Notes a save of a project (its `changed`). A project another tab deleted while this one still had it open is
 * listed again, as `row` says: its house was just saved, so the list must show it.
 */
export function touch(storage: ProjectStorage, id: string, now = Date.now(), row?: ProjectRow): ProjectIndex {
  // Listed only because its key was found (just written, after another tab deleted it): it keeps the name it had.
  const stored = storedRows(storage.getItem(PROJECTS_KEY))?.some((one) => one.id === id) ?? false
  const index = readIndex(storage)
  const listed = index.projects.some((one) => one.id === id)
  const name = !stored && row ? row.name : undefined
  const projects = listed
    ? index.projects.map((one) => (one.id === id ? { ...one, name: name ?? one.name, changed: now } : one))
    : [...index.projects, { ...(row ?? { id, name: id === FIRST_PROJECT_ID ? FIRST_PROJECT_NAME : 'Untitled', key: projectKey(id) }), changed: now }]
  return writeIndex(storage, projects)
}

/** What the Projects menu shows: the list and this tab's open project. Filled in by core/save. */
export const useProjects = create<{ projects: ProjectRow[]; openId: string | null }>(() => ({ projects: [], openId: null }))

/** The confirm a delete asks, naming the project (P4). */
export const deleteQuestion = (name: string): string => `Delete "${name}"? This cannot be undone.`

/** "just now", "5 min ago", "3 h ago", then the date. */
export function changedLabel(changed: number, now = Date.now()): string {
  if (changed <= 0) return 'earlier'
  const minutes = Math.floor((now - changed) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`
  return new Date(changed).toLocaleDateString()
}
