import {
  AUTOSAVE_DELAY_MS,
  FLOOR_MATERIALS,
  MIN_SHAPE_NODES,
  OPENING_KINDS,
  ROOF_STYLES,
  STORAGE_KEY,
  WALL_COLORS,
} from './constants'
import { useHouse } from './store'
import type { FloorShape, HouseDoc, Opening, RoofShape, Vec2, Wall } from './types'
import { useUI } from './ui'

// Parsing. Every reader takes an unknown value and the path used in error messages.

type Fields = Record<string, unknown>

function fail(path: string, expected: string): never {
  throw new Error(`${path} must be ${expected}`)
}

function object(value: unknown, path: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'an object')
  return value as Fields
}

function number(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(path, 'a finite number')
  return value
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, 'true or false')
  return value
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (!allowed.includes(value as T)) fail(path, `one of ${allowed.join(', ')}`)
  return value as T
}

function point(value: unknown, path: string): Vec2 {
  const p = object(value, path)
  return { x: number(p.x, `${path}.x`), z: number(p.z, `${path}.z`) }
}

function outline(value: unknown, path: string): Vec2[] {
  if (!Array.isArray(value) || value.length < MIN_SHAPE_NODES) fail(path, 'a list of at least 3 points')
  return value.map((item, i) => point(item, `${path}.${i}`))
}

/** A record keyed by id, where each entry's id matches its key. */
function collection<T>(
  doc: Fields,
  name: string,
  read: (fields: Fields, id: string, path: string) => T,
): Record<string, T> {
  const entries = Object.entries(object(doc[name], name)).map(([key, value]) => {
    const path = `${name}.${key}`
    const fields = object(value, path)
    if (fields.id !== key) fail(`${path}.id`, `"${key}"`)
    return [key, read(fields, key, path)] as const
  })
  return Object.fromEntries(entries)
}

function wall(f: Fields, id: string, path: string): Wall {
  const paint = object(f.paint, `${path}.paint`)
  return {
    id,
    a: point(f.a, `${path}.a`),
    b: point(f.b, `${path}.b`),
    bulge: number(f.bulge, `${path}.bulge`),
    paint: {
      left: oneOf(paint.left, WALL_COLORS, `${path}.paint.left`),
      right: oneOf(paint.right, WALL_COLORS, `${path}.paint.right`),
    },
  }
}

function floor(f: Fields, id: string, path: string): FloorShape {
  return {
    id,
    nodes: outline(f.nodes, `${path}.nodes`),
    material: oneOf(f.material, FLOOR_MATERIALS, `${path}.material`),
  }
}

function roof(f: Fields, id: string, path: string): RoofShape {
  return {
    id,
    nodes: outline(f.nodes, `${path}.nodes`),
    style: oneOf(f.style, ROOF_STYLES, `${path}.style`),
    pitchDeg: number(f.pitchDeg, `${path}.pitchDeg`),
    ridgeAlongFirstEdge: boolean(f.ridgeAlongFirstEdge, `${path}.ridgeAlongFirstEdge`),
  }
}

function readDoc(value: unknown): HouseDoc {
  const doc = object(value, 'The file')
  if (doc.version !== 1) fail('version', '1')
  const walls = collection(doc, 'walls', wall)
  const openings = collection(doc, 'openings', (f, id, path): Opening => {
    const { wallId } = f
    if (typeof wallId !== 'string' || !Object.hasOwn(walls, wallId)) fail(`${path}.wallId`, 'the id of a wall')
    return {
      id,
      wallId,
      kind: oneOf(f.kind, OPENING_KINDS, `${path}.kind`),
      offset: number(f.offset, `${path}.offset`),
      flip: boolean(f.flip, `${path}.flip`),
    }
  })
  return {
    version: 1,
    walls,
    openings,
    floors: collection(doc, 'floors', floor),
    roofs: collection(doc, 'roofs', roof),
  }
}

/** A valid document (unknown fields dropped), or an Error saying what is wrong. */
export function parseDoc(json: string): HouseDoc | Error {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return new Error('The file is not valid JSON')
  }
  try {
    return readDoc(value)
  } catch (error) {
    return error as Error
  }
}

// Autosave.

type DocStorage = Pick<Storage, 'getItem' | 'setItem'>

/**
 * Loads the saved house, then saves 300 ms after every change.
 * Call once, before the first render. Returns a function that stops saving.
 */
export function initPersistence(storage: DocStorage): () => void {
  try {
    const saved = storage.getItem(STORAGE_KEY)
    if (saved !== null) {
      const doc = parseDoc(saved)
      if (doc instanceof Error) useUI.getState().toast('Saved house could not be read')
      else useHouse.getState().load(doc)
    }
  } catch {
    // Reading storage can itself throw, e.g. when the browser blocks it.
    useUI.getState().toast('Saved house could not be read')
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  const write = () => {
    clearTimeout(timer)
    timer = undefined
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(useHouse.getState().doc))
    } catch {
      useUI.getState().toast('Could not save the house in this browser')
    }
  }
  const unsubscribe = useHouse.subscribe((state, previous) => {
    if (state.doc === previous.doc) return
    clearTimeout(timer)
    timer = setTimeout(write, AUTOSAVE_DELAY_MS)
  })
  // A reload inside the debounce window must not lose the last change.
  const flush = () => {
    if (timer !== undefined) write()
  }
  globalThis.addEventListener?.('pagehide', flush)

  return () => {
    clearTimeout(timer)
    unsubscribe()
    globalThis.removeEventListener?.('pagehide', flush)
  }
}

// Export and import.

export function exportDoc(): void {
  const json = JSON.stringify(useHouse.getState().doc, null, 2)
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'house.json'
  link.click()
  // Revoking in the same task can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url))
}

export async function importFile(file: Blob): Promise<void> {
  const { toast } = useUI.getState()
  let text: string
  try {
    text = await file.text()
  } catch {
    toast('The file could not be read')
    return
  }
  const doc = parseDoc(text)
  if (doc instanceof Error) {
    toast(`Import failed: ${doc.message}`)
    return
  }
  useHouse.getState().load(doc)
  toast('House imported')
}
