import {
  AUTOSAVE_DELAY_MS,
  COLUMN_SECTIONS,
  FLOOR_MATERIALS,
  GROUND_LEVEL_ID,
  MAX_LEVELS,
  MIN_SHAPE_NODES,
  OPENING_FILLS,
  OPENING_PRESETS,
  OPENING_PRESETS_LIST,
  PANES_ACROSS_MAX,
  PANES_DOWN_MAX,
  ROOF_OVERHANG,
  ROOF_SLAB_DEFAULT,
  ROOF_STYLES,
  STORAGE_KEY,
  WALL_COLORS,
  WALL_HEIGHT,
  WALL_THICKNESS,
  WINDOW_STYLES,
} from './constants'
import { useHouse } from './store'
import type {
  Column,
  FloorShape,
  HouseDoc,
  Id,
  Level,
  Opening,
  OpeningSpec,
  Panes,
  RoofShape,
  Stair,
  Vec2,
  Void,
  Wall,
} from './types'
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

function integer(value: unknown, min: number, max: number, path: string): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    fail(path, `a whole number from ${min} to ${max}`)
  }
  return value as number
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

/** What a reader needs to know about the document around the entry it reads. */
interface Context {
  version: number
  levelIds: ReadonlySet<Id>
}

/** Before v3 there was one level, so everything stood on the ground. */
function levelId(f: Fields, path: string, { version, levelIds }: Context): Id {
  if (version < 3) return GROUND_LEVEL_ID
  const id = f.levelId
  if (typeof id !== 'string' || !levelIds.has(id)) fail(`${path}.levelId`, 'the id of a level')
  return id
}

function levels(value: unknown, version: number): Level[] {
  if (version < 3) return [{ id: GROUND_LEVEL_ID, height: WALL_HEIGHT }]
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_LEVELS) {
    fail('levels', `a list of 1 to ${MAX_LEVELS} levels`)
  }
  const seen = new Set<string>()
  return value.map((item, i) => {
    const path = `levels.${i}`
    const f = object(item, path)
    const { id } = f
    if (typeof id !== 'string' || seen.has(id)) fail(`${path}.id`, 'a text id used once')
    if (i === 0 && id !== GROUND_LEVEL_ID) fail(`${path}.id`, `"${GROUND_LEVEL_ID}"`)
    seen.add(id)
    return { id, height: number(f.height, `${path}.height`) }
  })
}

/**
 * Before v3 the overhang ran from the wall centre line; since v3 it runs from the outer wall face,
 * half a wall thickness further out. The same roof edge stays where it was, down to flush.
 */
function overhangFromFace(centreLineOverhang: number): number {
  return Math.max(0, Math.round((centreLineOverhang - WALL_THICKNESS / 2) * 1e6) / 1e6)
}

function wall(f: Fields, id: string, path: string, context: Context): Wall {
  const paint = object(f.paint, `${path}.paint`)
  const read: Wall = {
    id,
    levelId: levelId(f, path, context),
    a: point(f.a, `${path}.a`),
    b: point(f.b, `${path}.b`),
    bulge: number(f.bulge, `${path}.bulge`),
    paint: {
      left: oneOf(paint.left, WALL_COLORS, `${path}.paint.left`),
      right: oneOf(paint.right, WALL_COLORS, `${path}.paint.right`),
    },
  }
  // v4: a tall wall reaches a level's top, or a height in metres; never both.
  if (context.version >= 4 && f.heightTo !== undefined) {
    if (typeof f.heightTo !== 'string' || !context.levelIds.has(f.heightTo)) fail(`${path}.heightTo`, 'the id of a level')
    read.heightTo = f.heightTo
  } else if (context.version >= 4 && f.height !== undefined) {
    read.height = number(f.height, `${path}.height`)
  }
  return read
}

function floor(f: Fields, id: string, path: string, context: Context): FloorShape {
  const platform = context.version >= 4
  return {
    id,
    levelId: levelId(f, path, context),
    nodes: outline(f.nodes, `${path}.nodes`),
    material: oneOf(f.material, FLOOR_MATERIALS, `${path}.material`),
    // Before v4 every floor lay flat.
    height: platform ? number(f.height, `${path}.height`) : 0,
    sidePaint: platform ? oneOf(f.sidePaint, WALL_COLORS, `${path}.sidePaint`) : 'chalk',
  }
}

function voidShape(f: Fields, id: string, path: string, context: Context): Void {
  return {
    id,
    levelId: levelId(f, path, context),
    nodes: outline(f.nodes, `${path}.nodes`),
    railing: boolean(f.railing, `${path}.railing`),
  }
}

/** A roof outline: at least 3 points, or 2 points joined by two curved edges (a round outline). */
function roof(f: Fields, id: string, path: string, context: Context): RoofShape {
  const { version } = context
  const nodes = version === 1 ? outline(f.nodes, `${path}.nodes`) : roofNodes(f.nodes, `${path}.nodes`)
  if (version === 1) {
    // v1 roofs: straight edges, the fixed 0.3 m overhang, on the wall tops, a 0.2 m slab.
    return {
      id,
      levelId: GROUND_LEVEL_ID,
      nodes,
      bulges: nodes.map(() => 0),
      style: oneOf(f.style, ['flat', 'gable'] as const, `${path}.style`),
      pitchDeg: number(f.pitchDeg, `${path}.pitchDeg`),
      ridgeAlongFirstEdge: boolean(f.ridgeAlongFirstEdge, `${path}.ridgeAlongFirstEdge`),
      overhang: overhangFromFace(ROOF_OVERHANG),
      baseOffset: 0,
      slabThickness: ROOF_SLAB_DEFAULT,
    }
  }
  const bulgesPath = `${path}.bulges`
  if (!Array.isArray(f.bulges) || f.bulges.length !== nodes.length) fail(bulgesPath, 'a list with one number per point')
  const bulges = f.bulges.map((b, i) => number(b, `${bulgesPath}.${i}`))
  if (nodes.length === 2 && bulges.some((b) => b === 0)) fail(bulgesPath, 'two curved edges when there are only 2 points')
  const overhang = number(f.overhang, `${path}.overhang`)
  return {
    id,
    levelId: levelId(f, path, context),
    nodes,
    bulges,
    style: oneOf(f.style, ROOF_STYLES, `${path}.style`),
    pitchDeg: number(f.pitchDeg, `${path}.pitchDeg`),
    ridgeAlongFirstEdge: boolean(f.ridgeAlongFirstEdge, `${path}.ridgeAlongFirstEdge`),
    overhang: version < 3 ? overhangFromFace(overhang) : overhang,
    baseOffset: number(f.baseOffset, `${path}.baseOffset`),
    slabThickness: number(f.slabThickness, `${path}.slabThickness`),
  }
}

function roofNodes(value: unknown, path: string): Vec2[] {
  if (!Array.isArray(value) || value.length < 2) fail(path, 'a list of at least 2 points')
  return value.map((item, i) => point(item, `${path}.${i}`))
}

function panes(value: unknown, path: string): Panes {
  const p = object(value, path)
  return { across: integer(p.across, 1, PANES_ACROSS_MAX, `${path}.across`), down: integer(p.down, 1, PANES_DOWN_MAX, `${path}.down`) }
}

/** v1 stored a fixed kind; v2 stores the size and fill that kind had. */
function openingSpec(f: Fields, path: string, version: number): OpeningSpec {
  if (version === 1) return structuredClone(OPENING_PRESETS[oneOf(f.kind, OPENING_PRESETS_LIST, `${path}.kind`)])
  return {
    width: number(f.width, `${path}.width`),
    height: number(f.height, `${path}.height`),
    sill: number(f.sill, `${path}.sill`),
    fill: oneOf(f.fill, OPENING_FILLS, `${path}.fill`),
    style: oneOf(f.style, WINDOW_STYLES, `${path}.style`),
    panes: panes(f.panes, `${path}.panes`),
  }
}

function column(f: Fields, id: string, path: string, context: Context): Column {
  return {
    id,
    levelId: levelId(f, path, context),
    at: point(f.at, `${path}.at`),
    section: oneOf(f.section, COLUMN_SECTIONS, `${path}.section`),
    width: number(f.width, `${path}.width`),
    height: number(f.height, `${path}.height`),
  }
}

function stair(f: Fields, id: string, path: string, context: Context): Stair {
  return {
    id,
    levelId: levelId(f, path, context),
    at: point(f.at, `${path}.at`),
    dir: integer(f.dir, 0, 3, `${path}.dir`) as Stair['dir'],
    width: number(f.width, `${path}.width`),
  }
}

/** Reads a version 1 to 4 document; older ones come back as version 4, looking the same. */
function readDoc(value: unknown): HouseDoc {
  const doc = object(value, 'The file')
  const version = doc.version
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4) fail('version', '1, 2, 3 or 4')
  const docLevels = levels(doc.levels, version)
  const context: Context = { version, levelIds: new Set(docLevels.map((level) => level.id)) }
  const read =
    <T>(reader: (f: Fields, id: string, path: string, context: Context) => T) =>
    (f: Fields, id: string, path: string) =>
      reader(f, id, path, context)
  const walls = collection(doc, 'walls', read(wall))
  const openings = collection(doc, 'openings', (f, id, path): Opening => {
    const { wallId } = f
    if (typeof wallId !== 'string' || !Object.hasOwn(walls, wallId)) fail(`${path}.wallId`, 'the id of a wall')
    return {
      id,
      wallId,
      offset: number(f.offset, `${path}.offset`),
      flip: boolean(f.flip, `${path}.flip`),
      ...openingSpec(f, path, version),
    }
  })
  return {
    version: 4,
    levels: docLevels,
    walls,
    openings,
    floors: collection(doc, 'floors', read(floor)),
    roofs: collection(doc, 'roofs', read(roof)),
    columns: version === 1 ? {} : collection(doc, 'columns', read(column)),
    stairs: version < 3 ? {} : collection(doc, 'stairs', read(stair)),
    voids: version < 4 ? {} : collection(doc, 'voids', read(voidShape)),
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
