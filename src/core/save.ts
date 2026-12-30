import { forgetProjectImages } from '../features/refimage/imageDb'
import { showBrief } from '../features/sitediagram/briefStore'
import { challengeDoc } from '../features/sitediagram/challenge'
import {
  AUTOSAVE_DELAY_MS,
  COLUMN_SECTIONS,
  CUSTOM_COLORS_MAX,
  CELL_PART_KINDS,
  FACADE_EASES,
  FACADE_KINDS,
  FACADE_MATERIAL_KINDS,
  FACADE_RULE_PROPERTIES,
  ALL_FLOOR_FINISH_KINDS,
  FLOOR_FINISH_KINDS,
  FREE_SHAPE_KINDS,
  GROUND_LEVEL_ID,
  MAX_LEVELS,
  MIN_SHAPE_NODES,
  OPENING_FILLS,
  OPENING_PRESETS,
  OPENING_SHAPES,
  PANES_ACROSS_MAX,
  PANES_DOWN_MAX,
  DEFAULT_GLASS,
  DEFAULT_SITE,
  GLASS_PATTERNS,
  GLASS_SIZE_MAX,
  GLASS_SIZE_MIN,
  GLASS_BLOCK_MAX,
  GLASS_BLOCK_MIN,
  GLASS_FLOOR_KINDS,
  GLASS_JOINT_MAX,
  GLASS_TINTS,
  GLASS_UNIT_KINDS,
  GLASS_UNIT_MM_MAX,
  GLASS_UNIT_MM_MIN,
  LATITUDE_MAX,
  LEVEL_GAP_MIN,
  PLATFORM_HEIGHT_MAX,
  RAILING_BASE_MAX,
  RAILING_MIN,
  FURNITURE_HEIGHT_MAX,
  LOT_DEFAULT,
  LOT_MAX,
  FURNITURE_SIZE_MAX,
  FURNITURE_SIZE_MIN,
  ROUND_MAX,
  ROUND_MIN,
  ROOF_OVERHANG,
  ROOF_OVERHANG_MAX,
  ROOF_SLAB_DEFAULT,
  ROOF_FINISH_KINDS,
  ROOF_STYLES,
  SHAPE_MODES,
  SHAPE_SIZE_MAX,
  SHAPE_SIZE_MIN,
  SLAB_THICKNESS,
  STAIR_CLIMB_MIN,
  STAIR_FINISH_KINDS,
  STAIR_GOING_MAX,
  STAIR_GOING_MIN,
  STAIR_GOING_STEP,
  STAIR_TREAD,
  SUNKEN_DEPTH_MAX,
  TRIM_FINISH_KINDS,
  WALL_FINISH_KINDS,
  WALL_HEIGHT,
  WALL_THICKNESS,
  WINDOW_STYLES,
  BEAM_SIZE_MAX,
  BEAM_SIZE_MIN,
  BEAM_SPACING_MAX,
  BEAM_SPACING_MIN,
  DORMER_FRONT_MAX,
  DORMER_FRONT_MIN,
  DORMER_STYLES,
  DORMER_WIDTH_MAX,
  DORMER_WIDTH_MIN,
  LOW_WALL_MIN,
  MANSARD_BREAK_MAX,
  MANSARD_BREAK_MIN,
  MANSARD_PITCH_MAX,
  ROOF_PITCH_MAX,
  ROOF_PITCH_MIN,
  DORMER_PITCH_MIN,
  REPEAT_COUNT_MAX,
  REPEAT_TOTAL_MAX,
  ROUNDNESS_MAX,
} from './constants'
import { arcLength } from '../features/walls/arc'
import { pointsOntoWallLines } from '../features/walls/ontoWallLines'
import { isCatalogId, TEXTURE_SCALE_MAX, TEXTURE_SCALE_MIN } from '../features/catalog/catalogRules'
import { DEFAULT_FINISH, isColorRef } from './finishes'
import { isSimplePolygon } from './geometry'
import { imageBytes, patternLimits } from './facadePattern'
import { archRise, facadeLimits } from './openingShape'
import { bottomOf, levelAbove, levelBase, stairClimb, wallBaseMax } from './levels'
import { STAIR_SPLIT_MIN } from './stairs'
import { isFlat } from '../features/shapes/flat'
import { letGoOfHost } from './carrier'
import { drawnStyle } from '../features/roofs/roofGeometry'
import { heldLift } from '../features/shapes/shapeRules'
import { emptyDoc } from './doc'
import {
  cleanName,
  createProject,
  deleteProject,
  deleteRefusal,
  duplicateProject,
  FIRST_PROJECT_ID,
  FIRST_PROJECT_NAME,
  indexIsNewer,
  NewerIndexError,
  OPEN_PROJECT_KEY,
  PROJECTS_KEY,
  projectKey,
  readIndex,
  renameProject,
  startingProject,
  touch,
  unreadableKey,
  useProjects,
  type ProjectRow,
  type ProjectStorage,
} from './projects'
import { useHouse } from './store'
import type {
  CatalogTexture,
  CellPart,
  CellPartKind,
  ColorRef,
  Column,
  Dormer,
  DormerStyle,
  Facade,
  FacadeDriver,
  FacadeEase,
  FacadeKind,
  FacadeMaterialKind,
  FacadePattern,
  FacadeRule,
  FacadeRuleProperty,
  Finish,
  FloorFinishKind,
  FloorShape,
  Follower,
  FreeShape,
  Furniture,
  FurnitureKind,
  FurnitureMark,
  HouseDoc,
  Id,
  Glass,
  GlassUnit,
  Level,
  Lot,
  Opening,
  OpeningSpec,
  Panes,
  PickedColours,
  Railing,
  RailingAlong,
  RailingKind,
  Repeat,
  RepeatMember,
  RoofShape,
  RoofStyle,
  RoomFinish,
  RoomLabel,
  ShapeAttach,
  ShapeSize,
  ShapeTurn,
  Side,
  Site,
  Stair,
  StairBend,
  StairStyle,
  Step3,
  StreetContext,
  StreetSide,
  Vec2,
  Void,
  Wall,
  WallFinish,
  FacadeWrap,
} from './types'
import { savedStyle, withStyle } from './streetStyle'
import { useUI } from './ui'
import { assertNoVirtual } from './virtual'
import { WALL_THICKNESS_MAX, WALL_THICKNESS_MIN } from './wallFaces'
import { recordsOf } from './collections'
import { furnitureHeightMax, isPlantKind, normalDeg } from '../features/furniture/furnitureKinds'
import { firstShape, plantShapes } from '../features/furniture/plantShapes'
import { roomName } from '../features/rooms/roomName'
import { RAILING_KINDS, RAILING_KINDS_V14, RAILING_KINDS_V22, railingMax } from '../features/railings/railingKinds'
import { dropStaleFollowers } from '../features/follow/links'
import { isRoomFollower, readFollower } from '../features/follow/pairs'
import { clampLotSide, clampToLot } from './lot'
import { fittedLot } from './minLot'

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

/** Absent stays absent; present must pass `read`. For the optional fields of v8. */
const optional = <T>(value: unknown, read: (value: unknown) => T): T | undefined => (value === undefined ? undefined : read(value))

/**
 * v14: hidden and locked, on walls, openings, floors, voids, roofs, columns, stairs, shapes and repeats. `true` is
 * kept; `false` or absent leaves the field out; anything else is refused. Before v10 there were none.
 */
function shownFlags(f: Fields, path: string, version: number): { hidden?: true; locked?: true; follower?: Id } {
  if (version < 10) return {}
  const flag = (value: unknown, where: string): true | undefined => (optional(value, (v) => boolean(v, where)) ? true : undefined)
  // v48 (save v30, SPEC v48 rule 1): the follower a part was made by, read from v30 only; anything not an id is none,
  // and one the file has no follower for is dropped after (dropStaleFollowers).
  const follower = version >= 30 && typeof f.follower === 'string' ? f.follower : undefined
  return defined({ hidden: flag(f.hidden, `${path}.hidden`), locked: flag(f.locked, `${path}.locked`), follower })
}

/**
 * v24 (save v19, SPEC H2): a wall's bottom, from v9 on. A base above its level's bound (the level's height less
 * LOW_WALL_MIN) is pulled in to the bound, as railings are; a negative one is refused. 0 is never stored.
 */
function wallBase(value: unknown, path: string, wall: Pick<Wall, 'levelId'>, levels: readonly Level[]): number | undefined {
  if (value === undefined) return undefined
  const base = number(value, path)
  const max = wallBaseMax({ levels: [...levels] }, wall)
  if (base < 0) fail(path, `0 to ${max} metres`)
  const pulled = Math.min(max, base)
  return pulled === 0 ? undefined : pulled
}

/** v13: a bottom above the floor (wall, column, stair): 0 < base <= PLATFORM_HEIGHT_MAX; 0 is never stored */
function standing(value: unknown, path: string, max = PLATFORM_HEIGHT_MAX): number | undefined {
  if (value === undefined) return undefined
  const base = number(value, path)
  if (base < 0 || base > max + 1e-9) fail(path, `0 to ${Math.round(max * 1e6) / 1e6} metres`)
  return base === 0 ? undefined : base
}

const OPENING_DEPTHS = ['left', 'middle', 'right'] as const
// v25 (save v20, SPEC V5): an opening's glazing, when it is set.
const GLAZINGS = ['fixed', 'sliding'] as const
const STAIR_KINDS = ['straight', 'l', 'u', 'spiral'] as const
// v36 (save v22): a pattern's fit, what it does at openings, and a perforated panel's holes.
const PATTERN_FITS = ['fixed', 'stretch', 'count'] as const
const PATTERN_AT_OPENINGS = ['skip', 'cut'] as const
const HOLE_SHAPES = ['round', 'square'] as const
// v15: a railing may be a repeat member, as a column is (SPEC v15 rule 12).
const REPEAT_KINDS = ['wall', 'opening', 'floor', 'roof', 'column', 'stair', 'void', 'shape', 'railing', 'furniture'] as const // v18: furniture
// v12's repeat caps live in constants since v19 (repeat/caps reads them, and the save now reads repeat/expand).
export { REPEAT_COUNT_MAX, REPEAT_TOTAL_MAX }

/** Leaves out the keys whose value is undefined, so an absent optional field stays absent. */
const defined = <T extends object>(fields: T): T =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as T

function point(value: unknown, path: string): Vec2 {
  const p = object(value, path)
  return { x: number(p.x, `${path}.x`), z: number(p.z, `${path}.z`) }
}

function outline(value: unknown, path: string): Vec2[] {
  if (!Array.isArray(value) || value.length < MIN_SHAPE_NODES) fail(path, 'a list of at least 3 points')
  return value.map((item, i) => point(item, `${path}.${i}`))
}

/** v1–v4 named a wall's paint and a platform's sides with these; each is now a plaster finish. */
const OLD_WALL_COLORS = ['chalk', 'sand', 'sage', 'clay', 'slate', 'ink'] as const
/** v1–v4's floor materials, each now a floor finish in its own colour */
const OLD_FLOOR_MATERIALS: readonly FloorFinishKind[] = ['oak', 'tile', 'stone', 'concrete']

function color(value: unknown, path: string): ColorRef {
  if (!isColorRef(value)) fail(path, 'a palette colour name or a colour as #rrggbb')
  return value
}

/**
 * The version of the file being read, for the one finish reader that every reader of a finish calls (readDoc sets it):
 * passing it through every caller would touch two dozen readers for one field.
 */
let fileVersion = 0

/**
 * v40 (save v25, SPEC v40 rule 2): a catalog texture: its id, scale and quarter turns, and nothing else. v47 (save v29,
 * SPEC v47 rule 2): and its hex tiling as the user set it, from v29 only; any other value is dropped (the default).
 */
function catalogTexture(value: unknown, path: string): CatalogTexture {
  const t = object(value, path)
  if (!isCatalogId(t.id)) fail(`${path}.id`, 'a Poly Haven texture id')
  const scale = number(t.scale, `${path}.scale`)
  if (scale < TEXTURE_SCALE_MIN || scale > TEXTURE_SCALE_MAX) fail(`${path}.scale`, `a number from ${TEXTURE_SCALE_MIN} to ${TEXTURE_SCALE_MAX}`)
  const read: CatalogTexture = { id: t.id, scale, turn: integer(t.turn, 0, 3, `${path}.turn`) as CatalogTexture['turn'] }
  if (fileVersion >= 29 && typeof t.hex === 'boolean') read.hex = t.hex
  return read
}

function finish<K extends string>(value: unknown, kinds: readonly K[], path: string): Finish<K> {
  const f = object(value, path)
  const read: Finish<K> = {
    kind: oneOf(f.kind, kinds, `${path}.kind`),
    color: color(f.color, `${path}.color`),
  }
  // Read from v25 only: an older file has none (and one written in by hand is not read, as with every later field).
  if (fileVersion >= 25 && f.texture !== undefined) read.texture = catalogTexture(f.texture, `${path}.texture`)
  return read
}

const wallFinish = (value: unknown, path: string): WallFinish => finish(value, WALL_FINISH_KINDS, path)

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
  levels: readonly Level[]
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
    const level: Level = { id, height: number(f.height, `${path}.height`) }
    // v13: a level may start at a height of its own; never the ground.
    if (version >= 9 && i > 0 && f.base !== undefined) {
      level.base = number(f.base, `${path}.base`)
    }
    // The ground stands on no slab, so an edge finish there is dropped.
    if (i > 0 && f.slabEdge !== undefined) level.slabEdge = wallFinish(f.slabEdge, `${path}.slabEdge`)
    return level
  })
}

/**
 * Before v3 the overhang ran from the wall centre line; since v3 it runs from the outer wall face,
 * half a wall thickness further out. The same roof edge stays where it was, down to flush.
 */
function overhangFromFace(centreLineOverhang: number): number {
  return Math.max(0, Math.round((centreLineOverhang - WALL_THICKNESS / 2) * 1e6) / 1e6)
}

const SIDES: readonly Side[] = ['left', 'right']

/** Before v5 a wall side had a paint colour; since v5 a finish, and maybe a lower band. */
function wallSides(f: Fields, path: string, version: number): Pick<Wall, 'finish' | 'band'> {
  if (version < 5) {
    const paint = object(f.paint, `${path}.paint`)
    const side = (s: Side) => DEFAULT_FINISH.wall(oneOf(paint[s], OLD_WALL_COLORS, `${path}.paint.${s}`))
    return { finish: { left: side('left'), right: side('right') } }
  }
  const sides = object(f.finish, `${path}.finish`)
  const read: Pick<Wall, 'finish' | 'band'> = {
    finish: {
      left: wallFinish(sides.left, `${path}.finish.left`),
      right: wallFinish(sides.right, `${path}.finish.right`),
    },
  }
  if (f.band !== undefined) {
    const bands = object(f.band, `${path}.band`)
    read.band = {}
    for (const s of SIDES) {
      if (bands[s] === undefined) continue
      const bandPath = `${path}.band.${s}`
      const band = object(bands[s], bandPath)
      read.band[s] = {
        height: number(band.height, `${bandPath}.height`),
        finish: wallFinish(band.finish, `${bandPath}.finish`),
      }
    }
  }
  return read
}

/**
 * Since v5 every slab sits on the wall tops below it, so each level top a tall wall passes adds
 * SLAB_THICKNESS to the height it needs to end where it did against the levels it passes.
 */
function slabbedHeight(height: number, wallLevelId: Id, levels: readonly Level[]): number {
  let top = 0
  let slabs = 0
  for (const level of levels.slice(levels.findIndex((l) => l.id === wallLevelId))) {
    top += level.height
    if (top >= height - 1e-6) break
    slabs += 1
  }
  return Math.round((height + slabs * SLAB_THICKNESS) * 1e6) / 1e6
}

/**
 * v36 (save v22, SPEC v36 rule 4): a pattern's cell, layout and rules. A part whose kind or material kind is not one
 * of the lists, or a prism of under 3 points, is dropped, and so is a rule whose property, ease or driver kind is not
 * one of the lists, a curve of under 2 points, or an image whose data is not width × height bytes; never the layer.
 * A number that is not one is refused, as everywhere; the rest is pulled into its limits.
 */
function patternOf(value: unknown, path: string): FacadePattern {
  const f = object(value, path)
  const cell = object(f.cell, `${path}.cell`)
  if (!Array.isArray(cell.parts)) fail(`${path}.cell.parts`, 'a list of parts')
  if (!Array.isArray(f.rules)) fail(`${path}.rules`, 'a list of rules')
  const n = (fields: Fields, key: string, where: string) => number(fields[key], `${where}.${key}`)
  const read: FacadePattern = {
    cell: {
      w: n(cell, 'w', `${path}.cell`),
      h: n(cell, 'h', `${path}.cell`),
      d: n(cell, 'd', `${path}.cell`),
      parts: cell.parts.flatMap((part, i) => cellPart(part, `${path}.cell.parts.${i}`) ?? []),
    },
    fit: oneOf(f.fit, PATTERN_FITS, `${path}.fit`),
    countX: n(f, 'countX', path),
    countY: n(f, 'countY', path),
    jointX: n(f, 'jointX', path),
    jointY: n(f, 'jointY', path),
    rowOffset: n(f, 'rowOffset', path),
    colOffset: n(f, 'colOffset', path),
    offsetX: n(f, 'offsetX', path),
    offsetY: n(f, 'offsetY', path),
    atOpenings: oneOf(f.atOpenings, PATTERN_AT_OPENINGS, `${path}.atOpenings`),
    rules: f.rules.flatMap((rule, i) => facadeRule(rule, `${path}.rules.${i}`) ?? []),
  }
  if (f.band !== undefined) {
    const band = object(f.band, `${path}.band`)
    read.band = { x0: n(band, 'x0', `${path}.band`), x1: n(band, 'x1', `${path}.band`), y0: n(band, 'y0', `${path}.band`), y1: n(band, 'y1', `${path}.band`) }
  }
  if (f.preset !== undefined) {
    if (typeof f.preset !== 'string') fail(`${path}.preset`, 'a name')
    read.preset = f.preset
  }
  return patternLimits(read)
}

/** v36: one part of a pattern's cell; null (dropped) for a kind or material kind not in the lists, or a prism of under 3 points. */
function cellPart(value: unknown, path: string): CellPart | null {
  const f = object(value, path)
  const material = object(f.material, `${path}.material`)
  if (!CELL_PART_KINDS.includes(f.kind as CellPartKind) || !FACADE_MATERIAL_KINDS.includes(material.kind as FacadeMaterialKind)) return null
  const kind = f.kind as CellPartKind
  const n = (key: string) => number(f[key], `${path}.${key}`)
  const read: CellPart = {
    kind,
    x: n('x'),
    y: n('y'),
    z: n('z'),
    sx: n('sx'),
    sy: n('sy'),
    sz: n('sz'),
    pitch: n('pitch'),
    yaw: n('yaw'),
    roll: n('roll'),
    material: { kind: material.kind as FacadeMaterialKind, color: color(material.color, `${path}.material.color`) },
  }
  if (kind === 'prism') {
    if (!Array.isArray(f.outline) || f.outline.length < 3) return null
    read.outline = f.outline.map((p, i) => point(p, `${path}.outline.${i}`))
  }
  if (kind === 'panel' && f.holes !== undefined) {
    const holes = object(f.holes, `${path}.holes`)
    read.holes = {
      shape: oneOf(holes.shape, HOLE_SHAPES, `${path}.holes.shape`),
      pitch: number(holes.pitch, `${path}.holes.pitch`),
      open: number(holes.open, `${path}.holes.open`),
    }
  }
  return read
}

/** v36: one rule of a pattern; null (dropped) for a property, ease or driver kind not in the lists, or a driver that cannot be one. */
function facadeRule(value: unknown, path: string): FacadeRule | null {
  const f = object(value, path)
  const d = object(f.driver, `${path}.driver`)
  if (!FACADE_RULE_PROPERTIES.includes(f.property as FacadeRuleProperty) || !FACADE_EASES.includes(f.ease as FacadeEase)) return null
  const where = `${path}.driver`
  const n = (key: string) => number(d[key], `${where}.${key}`)
  let driver: FacadeDriver
  switch (d.kind) {
    case 'constant':
      driver = { kind: 'constant', value: n('value') }
      break
    case 'wave':
      driver = { kind: 'wave', direction: n('direction'), length: n('length'), phase: n('phase') }
      break
    case 'point':
      driver = { kind: 'point', x: n('x'), y: n('y'), radius: n('radius') }
      break
    case 'curve':
      if (!Array.isArray(d.points)) fail(`${where}.points`, 'a list of points')
      if (d.points.length < 2) return null
      driver = { kind: 'curve', points: d.points.map((p, i) => point(p, `${where}.points.${i}`)), radius: n('radius') }
      break
    case 'noise':
      driver = { kind: 'noise', scale: n('scale'), seed: n('seed') }
      break
    case 'height':
      driver = { kind: 'height' }
      break
    case 'openings':
      driver = { kind: 'openings', radius: n('radius') }
      break
    case 'image': {
      if (typeof d.data !== 'string') fail(`${where}.data`, 'base64 text')
      driver = { kind: 'image', data: d.data, width: n('width'), height: n('height') }
      if (!imageBytes(driver)) return null
      break
    }
    default:
      return null
  }
  return { property: f.property as FacadeRuleProperty, driver, min: number(f.min, `${path}.min`), max: number(f.max, `${path}.max`), ease: f.ease as FacadeEase }
}

/**
 * v16: one facade layer, its numbers pulled into their limits; undefined when its kind is not one of FACADE_KINDS.
 * v36 (save v22): a pattern layer is read from v22 only; before that its kind is unknown, as any other would be.
 */
function facade(value: unknown, path: string, version: number): Facade | undefined {
  const f = object(value, path)
  if (!FACADE_KINDS.includes(f.kind as FacadeKind) || (f.kind === 'pattern' && version < 22)) return undefined
  const read: Facade = {
    kind: f.kind as FacadeKind,
    gap: number(f.gap, `${path}.gap`),
    depth: number(f.depth, `${path}.depth`),
    size: number(f.size, `${path}.size`),
    spacing: number(f.spacing, `${path}.spacing`),
    finish: finish(f.finish, TRIM_FINISH_KINDS, `${path}.finish`),
  }
  if (optional(f.overOpenings, (v) => boolean(v, `${path}.overOpenings`))) read.overOpenings = true
  if (read.kind === 'pattern') read.pattern = patternOf(f.pattern, `${path}.pattern`)
  return facadeLimits(read)
}

/** v38 (save v23): a wrap's id (1..64 characters), a finite `at` and a boolean `back`; undefined for anything else. */
function wrapOf(value: unknown): FacadeWrap | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { id, at, back } = value as Record<string, unknown>
  if (typeof id !== 'string' || id.length < 1 || id.length > 64) return undefined
  if (typeof at !== 'number' || !Number.isFinite(at) || typeof back !== 'boolean') return undefined
  return { id, at, back }
}

function wall(f: Fields, id: string, path: string, context: Context): Wall {
  const read: Wall = {
    id,
    levelId: levelId(f, path, context),
    a: point(f.a, `${path}.a`),
    b: point(f.b, `${path}.b`),
    bulge: number(f.bulge, `${path}.bulge`),
    ...wallSides(f, path, context.version),
  }
  // v8: a wall's own thickness, and its body off the line; held within the limits, faces never past the line.
  if (context.version >= 8) {
    const thickness = optional(f.thickness, (v) => number(v, `${path}.thickness`))
    if (thickness !== undefined) read.thickness = Math.min(WALL_THICKNESS_MAX, Math.max(WALL_THICKNESS_MIN, thickness))
    const offset = optional(f.offset, (v) => number(v, `${path}.offset`))
    const half = (read.thickness ?? WALL_THICKNESS) / 2
    if (offset !== undefined && offset !== 0) read.offset = Math.min(half, Math.max(-half, offset))
  }
  if (context.version >= 9) Object.assign(read, defined({ base: wallBase(f.base, `${path}.base`, read, context.levels) }))
  Object.assign(read, shownFlags(f, path, context.version))
  // v15: a wall up to the roof; false or absent is left out.
  if (context.version >= 11 && optional(f.toRoof, (v) => boolean(v, `${path}.toRoof`))) read.toRoof = true
  // v16 (since v12): a facade layer per face; a side whose kind is not one of the four has none.
  if (context.version >= 12 && f.facade !== undefined) {
    const layers = object(f.facade, `${path}.facade`)
    const facades: Partial<Record<Side, Facade>> = {}
    for (const s of SIDES) {
      if (layers[s] === undefined) continue
      const layer = facade(layers[s], `${path}.facade.${s}`, context.version)
      if (!layer) continue
      // v38 (save v23, SPEC v38 rule 12): a pattern face's place in a wrap; one that does not read drops the wrap only.
      const wrap = context.version >= 23 && layer.kind === 'pattern' ? wrapOf(object(layers[s], `${path}.facade.${s}`).wrap) : undefined
      facades[s] = wrap ? { ...layer, wrap } : layer
    }
    if (Object.keys(facades).length) read.facade = facades
  }
  // v4: a tall wall reaches a level's top, or a height in metres; never both.
  if (context.version >= 4 && f.heightTo !== undefined) {
    if (typeof f.heightTo !== 'string' || !context.levelIds.has(f.heightTo)) fail(`${path}.heightTo`, 'the id of a level')
    read.heightTo = f.heightTo
  } else if (context.version >= 4 && f.height !== undefined) {
    const height = number(f.height, `${path}.height`)
    read.height = context.version < 5 ? slabbedHeight(height, read.levelId, context.levels) : height
  }
  // v17 (since v13): a low wall is lower than its level, so it takes no height, heightTo or toRoof; its top is pulled
  // into LOW_WALL_MIN..its level's wall height.
  if (context.version >= 13 && f.low !== undefined) {
    const level = context.levels.find((l) => l.id === read.levelId)!
    read.low = Math.min(level.height, Math.max(LOW_WALL_MIN, number(f.low, `${path}.low`)))
    delete read.height
    delete read.heightTo
    delete read.toRoof
  }
  // v42 (save v26, SPEC v42 P1): its painted ends and top; absent, they wear the outside face's finish.
  if (context.version >= 26 && f.ends !== undefined) read.ends = wallFinish(f.ends, `${path}.ends`)
  if (context.version >= 26 && f.top !== undefined) read.top = wallFinish(f.top, `${path}.top`)
  return read
}

/** v13: a floor on the ground may sink to SUNKEN_DEPTH_MAX below it; elsewhere, and before v9, no check (as before). */
function floorHeight(value: unknown, path: string, level: Id, version: number): number {
  const height = number(value, path)
  if (version < 9 || height >= 0) return height
  if (level !== GROUND_LEVEL_ID || height < -SUNKEN_DEPTH_MAX - 1e-9) fail(path, `0 or more, or down to -${SUNKEN_DEPTH_MAX} on the ground`)
  return height
}

/** v19 (save v15): a floor's bulges, one per edge as a roof's; written only when one is bent, so absent reads as straight. */
function floorBulges(value: unknown, path: string, nodes: number): number[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length !== nodes) fail(path, 'a list with one number per point')
  const bulges = value.map((b, i) => number(b, `${path}.${i}`))
  return bulges.some((b) => b !== 0) ? bulges : undefined
}

/** v19: the ground finishes are read from v15 only. */
const floorKinds = (version: number): readonly FloorFinishKind[] => (version >= 15 ? ALL_FLOOR_FINISH_KINDS : FLOOR_FINISH_KINDS)
/** v24 (save v19, SPEC v24 F1): a drawn floor may also be glass; a room's finish is read with floorKinds and never is. */
const drawnFloorKinds = (version: number): readonly FloorFinishKind[] =>
  version >= 19 ? [...floorKinds(version), ...GLASS_FLOOR_KINDS] : floorKinds(version)

/**
 * v46 (save v28, SPEC v46 rule 2): a floor's or roof's Smooth points, Smooth blend and Roundness, read from v28 only and
 * leniently: a `smooth` list that is not one boolean per point is dropped (every point Sharp), as is one with no Smooth
 * point; the Roundness is pulled into 0..ROUNDNESS_MAX; a Smooth blend other than true is dropped.
 */
function smoothFields(f: Fields, count: number, version: number): Pick<FloorShape, 'smooth' | 'smoothBlend' | 'roundness'> {
  if (version < 28) return {}
  const read: Pick<FloorShape, 'smooth' | 'smoothBlend' | 'roundness'> = {}
  const smooth = f.smooth
  if (Array.isArray(smooth) && smooth.length === count && smooth.every((v) => typeof v === 'boolean') && smooth.some(Boolean)) read.smooth = [...(smooth as boolean[])]
  if (f.smoothBlend === true) read.smoothBlend = true
  if (typeof f.roundness === 'number' && Number.isFinite(f.roundness)) read.roundness = Math.min(ROUNDNESS_MAX, Math.max(0, f.roundness))
  return read
}

function floor(f: Fields, id: string, path: string, context: Context): FloorShape {
  const { version } = context
  const platform = version >= 4
  const nodes = outline(f.nodes, `${path}.nodes`)
  return {
    id,
    levelId: levelId(f, path, context),
    nodes,
    ...(version >= 15 ? defined({ bulges: floorBulges(f.bulges, `${path}.bulges`, nodes.length) }) : {}),
    ...smoothFields(f, nodes.length, version),
    finish:
      version >= 5
        ? finish(f.finish, drawnFloorKinds(version), `${path}.finish`)
        : DEFAULT_FINISH.floor(oneOf(f.material, OLD_FLOOR_MATERIALS, `${path}.material`)),
    // Before v4 every floor lay flat.
    height: platform ? floorHeight(f.height, `${path}.height`, levelId(f, path, context), version) : 0,
    sideFinish:
      version >= 5
        ? wallFinish(f.sideFinish, `${path}.sideFinish`)
        : DEFAULT_FINISH.wall(platform ? oneOf(f.sidePaint, OLD_WALL_COLORS, `${path}.sidePaint`) : 'chalk'),
    ...ownPaint(f, 'edge', path, version),
    ...shownFlags(f, path, version),
  }
}

function voidShape(f: Fields, id: string, path: string, context: Context): Void {
  // v39 (save v24, SPEC v39 rule 1): curved edges, and a round void of 2 points, are read from v24 only.
  const curved = context.version >= 24
  const nodes = curved ? roofNodes(f.nodes, `${path}.nodes`) : outline(f.nodes, `${path}.nodes`)
  const bulges = curved ? floorBulges(f.bulges, `${path}.bulges`, nodes.length) : undefined
  // Both bowed the same way round (one each side of the chord), or the two edges would close on no area.
  if (nodes.length === 2 && (!bulges || bulges.some((b) => b === 0) || Math.sign(bulges[0]) !== Math.sign(bulges[1]))) {
    fail(`${path}.bulges`, 'two curved edges bowed apart when there are only 2 points')
  }
  return {
    id,
    levelId: levelId(f, path, context),
    nodes,
    ...defined({ bulges }),
    railing: boolean(f.railing, `${path}.railing`),
    railingFinish:
      context.version >= 5
        ? finish(f.railingFinish, TRIM_FINISH_KINDS, `${path}.railingFinish`)
        : DEFAULT_FINISH.steel(),
    // v55 (save v35, SPEC v55 rules 14 and 15): the railing's style and its colours; read from v35 only.
    ...(context.version >= 35
      ? defined({
          railingStyle: styleOf(f.railingStyle),
          railingRail: optional(f.railingRail, (v) => finish(v, TRIM_FINISH_KINDS, `${path}.railingRail`)),
          railingPicked: pickedOf(f.railingPicked),
        })
      : {}),
    ...ownPaint(f, 'rim', path, context.version),
    ...shownFlags(f, path, context.version),
  }
}

/** A roof outline: at least 3 points, or 2 points joined by two curved edges (a round outline). */
/** v15: a stair's handrail sides (a railing's kinds are in railings/railingKinds); the new roof styles are read from v11 only. */
const HANDRAIL_SIDES = ['left', 'right', 'both'] as const
/** v55 (save v35, SPEC v55 rule 11): a handrail that follows the open sides, read from v35 only. */
const HANDRAIL_SIDES_V35 = [...HANDRAIL_SIDES, 'auto'] as const
const STAIR_STYLES: readonly StairStyle[] = ['classic', 'steelWood', 'glass', 'plaster']

/** v55 (SPEC v55 rule 14): a part's style; one this version does not know is dropped, so the part is Plain, not refused. */
const styleOf = (value: unknown): StairStyle | undefined => STAIR_STYLES.find((style) => style === value)

/** v55 (SPEC v55 rule 15): the colours a hand chose; anything that does not say so is dropped, not refused. */
function pickedOf(value: unknown): PickedColours | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { wood, frame } = value as Fields
  const picked: PickedColours = defined({ wood: wood === true ? true : undefined, frame: frame === true ? true : undefined })
  return Object.keys(picked).length > 0 ? picked : undefined
}

/**
 * v55 (SPEC v55 rule 1): a stair's landings, or none when they are not a list of them: one that is no landing drops the
 * whole list, for the rest would climb another way, and the stair is then what its `kind` says. More steps before a landing
 * than `split` may hold are pulled in to that.
 */
function bendsOf(value: unknown): StairBend[] | undefined {
  if (!Array.isArray(value)) return undefined
  const bends = value.flatMap((bend: unknown): StairBend[] => {
    if (typeof bend !== 'object' || bend === null) return []
    const { steps, turn, half, close } = bend as Fields
    const side = SIDES.find((one) => one === turn)
    if (!Number.isInteger(steps) || (steps as number) < STAIR_SPLIT_MIN || !side) return []
    const read: StairBend = { steps: Math.min(steps as number, 99), turn: side }
    if (half !== true) return [read]
    return [close === true ? { ...read, half: true, close: true } : { ...read, half: true }]
  })
  return bends.length === value.length ? bends : undefined
}
const ROOF_STYLES_V10 = ['flat', 'gable', 'cone'] as const

/** v15: a roof's high edge (shed): an index into its nodes. A whole number past its edges is left out, as an out-of-range size is pulled in. */
function highEdge(value: unknown, path: string, edges: number): number | undefined {
  if (value === undefined) return undefined
  if (!Number.isInteger(value)) fail(path, 'a whole number')
  return (value as number) < edges ? (value as number) : undefined
}

/** v17 (since v13): a value within [min, max] (with a hair's slack), as a dormer's or beam's size must be. */
const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min - 1e-9 && value <= max + 1e-9

/** v17: a finish read, or undefined when it is not one; a beam with a bad finish is dropped, not refused. */
function finishOrUndefined<K extends string>(value: unknown, kinds: readonly K[]): Finish<K> | undefined {
  try {
    return finish(value, kinds, 'finish')
  } catch {
    return undefined
  }
}

/** v17: a roof's beams, or none: a spacing, size or finish out of its limits drops the whole set. */
function beams(value: unknown): RoofShape['beams'] | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const b = value as Fields
  if (!within(b.spacing, BEAM_SPACING_MIN, BEAM_SPACING_MAX) || !within(b.size, BEAM_SIZE_MIN, BEAM_SIZE_MAX)) return undefined
  const trim = finishOrUndefined(b.finish, TRIM_FINISH_KINDS)
  return trim ? { spacing: b.spacing, size: b.size, finish: trim } : undefined
}

/** v17: one dormer; one whose id, style or size is not valid is dropped (SPEC v17 rule 3), not refused. */
function dormer(value: unknown, path: string): Dormer | undefined {
  const f = object(value, path)
  if (typeof f.id !== 'string' || !DORMER_STYLES.includes(f.style as DormerStyle)) return undefined
  if (
    !within(f.width, DORMER_WIDTH_MIN, DORMER_WIDTH_MAX) ||
    !within(f.frontHeight, DORMER_FRONT_MIN, DORMER_FRONT_MAX) ||
    !within(f.pitchDeg, DORMER_PITCH_MIN, ROOF_PITCH_MAX)
  ) {
    return undefined
  }
  return {
    id: f.id,
    at: point(f.at, `${path}.at`),
    width: f.width,
    frontHeight: f.frontHeight,
    style: f.style as DormerStyle,
    pitchDeg: f.pitchDeg,
    windowStyle: oneOf(f.windowStyle, WINDOW_STYLES, `${path}.windowStyle`),
    panes: panes(f.panes, `${path}.panes`),
    finish: wallFinish(f.finish, `${path}.finish`),
    roofFinish: finish(f.roofFinish, ROOF_FINISH_KINDS, `${path}.roofFinish`),
  }
}

/** v17: a roof's dormers that are valid; a roof with none has no key. */
function dormerList(value: unknown, path: string): Dormer[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) fail(path, 'a list')
  const kept = value.flatMap((item, i) => {
    const one = dormer(item, `${path}.${i}`)
    return one ? [one] : []
  })
  return kept.length ? kept : undefined
}

/** v17 (since v13): a roof's ceiling, its finish, beams, mansard break and dormers; each is left out when absent or not valid. */
function roofV13(f: Fields, path: string, style: RoofStyle): Partial<RoofShape> {
  const read: Partial<RoofShape> = defined({
    ceiling: f.ceiling === 'flat' ? ('flat' as const) : undefined,
    ceilingFinish: optional(f.ceilingFinish, (v) => wallFinish(v, `${path}.ceilingFinish`)),
    beams: beams(f.beams),
    // A break is only a mansard's; pulled into its limits, as a height is.
    breakHeight:
      style === 'mansard'
        ? optional(f.breakHeight, (v) => Math.min(MANSARD_BREAK_MAX, Math.max(MANSARD_BREAK_MIN, number(v, `${path}.breakHeight`))))
        : undefined,
    // The upper slope's pitch is a mansard's only, pulled into the pitch limits.
    pitchDegUpper:
      style === 'mansard'
        ? optional(f.pitchDegUpper, (v) => Math.min(ROOF_PITCH_MAX, Math.max(ROOF_PITCH_MIN, number(v, `${path}.pitchDegUpper`))))
        : undefined,
  })
  const dormers = dormerList(f.dormers, `${path}.dormers`)
  if (dormers) read.dormers = dormers
  return read
}

/** v17: the styles a save of each version may name; mansard is from v13, as the others came in v10 and v11. */
const ROOF_STYLES_V12: readonly RoofStyle[] = ROOF_STYLES.filter((style) => style !== 'mansard')
const roofStyles = (version: number): readonly RoofStyle[] => (version >= 13 ? ROOF_STYLES : version >= 11 ? ROOF_STYLES_V12 : ROOF_STYLES_V10)

/** Since v5 a roof's slopes and ends have finishes; before, the look every roof had. */
function roofFinishes(
  f: Fields,
  path: string,
  version: number,
  style: RoofShape['style'],
): Pick<RoofShape, 'slopes' | 'ends'> {
  if (version < 5)
    return {
      slopes: DEFAULT_FINISH.slopes(style === 'flat'),
      ends: DEFAULT_FINISH.ends(style === 'flat'),
    }
  return {
    slopes: finish(f.slopes, ROOF_FINISH_KINDS, `${path}.slopes`),
    ends: wallFinish(f.ends, `${path}.ends`),
  }
}

function roof(f: Fields, id: string, path: string, context: Context): RoofShape {
  const { version } = context
  const nodes = version === 1 ? outline(f.nodes, `${path}.nodes`) : roofNodes(f.nodes, `${path}.nodes`)
  if (version === 1) {
    // v1 roofs: straight edges, the fixed 0.3 m overhang, on the wall tops, a 0.2 m slab.
    const style = oneOf(f.style, ['flat', 'gable'] as const, `${path}.style`)
    const pitchDeg = number(f.pitchDeg, `${path}.pitchDeg`)
    return {
      id,
      levelId: GROUND_LEVEL_ID,
      nodes,
      bulges: nodes.map(() => 0),
      style,
      pitchDeg,
      pitchDegB: pitchDeg,
      ridgeAlongFirstEdge: boolean(f.ridgeAlongFirstEdge, `${path}.ridgeAlongFirstEdge`),
      overhangs: nodes.map(() => overhangFromFace(ROOF_OVERHANG)),
      baseOffset: 0,
      slabThickness: ROOF_SLAB_DEFAULT,
      ...roofFinishes(f, path, version, style),
    }
  }
  const bulgesPath = `${path}.bulges`
  if (!Array.isArray(f.bulges) || f.bulges.length !== nodes.length) fail(bulgesPath, 'a list with one number per point')
  const bulges = f.bulges.map((b, i) => number(b, `${bulgesPath}.${i}`))
  if (nodes.length === 2 && bulges.some((b) => b === 0)) fail(bulgesPath, 'two curved edges when there are only 2 points')
  const style = oneOf(f.style, roofStyles(version), `${path}.style`)
  // v17: a mansard's lower pitch may go up to MANSARD_PITCH_MAX, pulled into it; other styles read as before.
  const pitchDeg =
    style === 'mansard'
      ? Math.min(MANSARD_PITCH_MAX, Math.max(ROOF_PITCH_MIN, number(f.pitchDeg, `${path}.pitchDeg`)))
      : number(f.pitchDeg, `${path}.pitchDeg`)
  return {
    id,
    levelId: levelId(f, path, context),
    nodes,
    bulges,
    ...smoothFields(f, nodes.length, version),
    style,
    pitchDeg,
    pitchDegB: version < 6 ? pitchDeg : number(f.pitchDegB, `${path}.pitchDegB`),
    ridgeAlongFirstEdge: boolean(f.ridgeAlongFirstEdge, `${path}.ridgeAlongFirstEdge`),
    overhangs: overhangs(f, path, version, nodes.length),
    baseOffset: number(f.baseOffset, `${path}.baseOffset`),
    slabThickness: number(f.slabThickness, `${path}.slabThickness`),
    ...roofFinishes(f, path, version, style),
    // v15: a shed's high edge, from v11.
    ...(version >= 11 ? defined({ highEdge: highEdge(f.highEdge, `${path}.highEdge`, nodes.length) }) : {}),
    // v17: a ceiling, beams, a mansard's break and dormers, from v13.
    ...(version >= 13 ? roofV13(f, path, style) : {}),
    ...shownFlags(f, path, version),
  }
}

/** Since v6 one overhang per edge; before, the roof's one overhang on every edge. */
function overhangs(f: Fields, path: string, version: number, edges: number): number[] {
  if (version < 6) {
    const overhang = number(f.overhang, `${path}.overhang`)
    return Array.from({ length: edges }, () => (version < 3 ? overhangFromFace(overhang) : overhang))
  }
  const where = `${path}.overhangs`
  if (!Array.isArray(f.overhangs) || f.overhangs.length !== edges) fail(where, 'a list with one number per point')
  return f.overhangs.map((o, i) => {
    const value = number(o, `${where}.${i}`)
    if (value < 0 || value > ROOF_OVERHANG_MAX) fail(`${where}.${i}`, `a number from 0 to ${ROOF_OVERHANG_MAX}`)
    return value
  })
}

function roofNodes(value: unknown, path: string): Vec2[] {
  if (!Array.isArray(value) || value.length < 2) fail(path, 'a list of at least 2 points')
  return value.map((item, i) => point(item, `${path}.${i}`))
}

function panes(value: unknown, path: string): Panes {
  const p = object(value, path)
  return { across: integer(p.across, 1, PANES_ACROSS_MAX, `${path}.across`), down: integer(p.down, 1, PANES_DOWN_MAX, `${path}.down`) }
}

/** The kinds a v1 save could hold: the presets as they were then, before the Glass wall. */
const V1_OPENING_KINDS = ['door', 'doubleDoor', 'windowSmall', 'windowTall'] as const

/** v1 stored a fixed kind; v2 stores the size and fill that kind had. */
function openingSpec(f: Fields, path: string, version: number): OpeningSpec {
  if (version === 1) return structuredClone(OPENING_PRESETS[oneOf(f.kind, V1_OPENING_KINDS, `${path}.kind`)])
  const spec: OpeningSpec = {
    width: number(f.width, `${path}.width`),
    height: number(f.height, `${path}.height`),
    sill: number(f.sill, `${path}.sill`),
    fill: oneOf(f.fill, OPENING_FILLS, `${path}.fill`),
    style: oneOf(f.style, WINDOW_STYLES, `${path}.style`),
    panes: panes(f.panes, `${path}.panes`),
  }
  return version >= 12 ? openingShapeFields(f, path, spec) : spec
}

/**
 * v16 (since v12): an opening's shape. A round one is a circle, its diameter (the width) pulled into its limits and its
 * height set to it (a round door is read as a rectangle); an arch's rise is pulled into its limits, and absent stays absent (a semicircle). Other shapes
 * keep no rise.
 */
function openingShapeFields(f: Fields, path: string, spec: OpeningSpec): OpeningSpec {
  const shape = optional(f.shape, (v) => oneOf(v, OPENING_SHAPES, `${path}.shape`))
  if (shape === undefined) return spec
  if (shape === 'round') {
    // A door is never round (SPEC v16 rule 5): one saved so is read as the rectangle it can be.
    if (spec.fill === 'door' || spec.fill === 'doubleDoor') return spec
    const width = Math.min(ROUND_MAX, Math.max(ROUND_MIN, spec.width))
    return { ...spec, shape, width, height: width }
  }
  const rise = shape === 'arch' ? optional(f.rise, (v) => number(v, `${path}.rise`)) : undefined
  return rise === undefined ? { ...spec, shape } : { ...spec, shape, rise: archRise({ ...spec, shape, rise }) }
}

function column(f: Fields, id: string, path: string, context: Context): Column {
  return {
    id,
    levelId: levelId(f, path, context),
    at: point(f.at, `${path}.at`),
    section: oneOf(f.section, COLUMN_SECTIONS, `${path}.section`),
    width: number(f.width, `${path}.width`),
    height: number(f.height, `${path}.height`),
    finish: context.version >= 5 ? finish(f.finish, TRIM_FINISH_KINDS, `${path}.finish`) : DEFAULT_FINISH.steel(),
    ...(context.version >= 9 ? defined({ base: standing(f.base, `${path}.base`) }) : {}),
    ...shownFlags(f, path, context.version),
  }
}

function stair(f: Fields, id: string, path: string, context: Context): Stair {
  const read: Stair = {
    id,
    levelId: levelId(f, path, context),
    at: point(f.at, `${path}.at`),
    dir: integer(f.dir, 0, 3, `${path}.dir`) as Stair['dir'],
    width: number(f.width, `${path}.width`),
    finish: context.version >= 5 ? finish(f.finish, STAIR_FINISH_KINDS, `${path}.finish`) : DEFAULT_FINISH.stair(),
    ...(context.version >= 8
      ? defined({
          kind: optional(f.kind, (v) => oneOf(v, STAIR_KINDS, `${path}.kind`)),
          turn: optional(f.turn, (v) => oneOf(v, SIDES, `${path}.turn`)),
          split: optional(f.split, (v) => integer(v, 1, 99, `${path}.split`)),
          railing: optional(f.railing, (v) => boolean(v, `${path}.railing`)),
        })
      : {}),
    ...(context.version >= 9
      ? defined({
          base: standing(f.base, `${path}.base`),
          climb: optional(f.climb, (v) => {
            const climb = number(v, `${path}.climb`)
            if (climb < STAIR_CLIMB_MIN - 1e-9) fail(`${path}.climb`, `at least ${STAIR_CLIMB_MIN} metres`)
            return climb
          }),
        })
      : {}),
    // v15: a handrail on one side or both, seen climbing; absent = none.
    ...(context.version >= 11
      ? defined({ handrail: optional(f.handrail, (v) => oneOf(v, context.version >= 35 ? HANDRAIL_SIDES_V35 : HANDRAIL_SIDES, `${path}.handrail`)) })
      : {}),
    // v25 (save v20, SPEC V20): a stair's going; read from v20 only.
    ...(context.version >= 20 ? defined({ going: stairGoing(f.going, `${path}.going`) }) : {}),
    // v55 (save v35, SPEC v55): its landings, its style and that style's colours; read from v35 only.
    ...(context.version >= 35
      ? defined({
          bends: bendsOf(f.bends),
          style: styleOf(f.style),
          frame: optional(f.frame, (v) => finish(v, TRIM_FINISH_KINDS, `${path}.frame`)),
          picked: pickedOf(f.picked),
        })
      : {}),
    ...ownPaint(f, 'rim', path, context.version),
    ...shownFlags(f, path, context.version),
  }
  // v14 (Q23, rule 22): a climb that would take the stair's top past the floor above is cut down to reach it: left out.
  // On the top level there is no floor above, so nothing is cut (as stairProblem allows).
  if (read.climb !== undefined && levelAbove({ levels: context.levels } as unknown as HouseDoc, read.levelId)) {
    const reach = stairClimb({ levels: context.levels } as unknown as HouseDoc, read.levelId)
    if (bottomOf(read) + read.climb > reach + 1e-6) delete read.climb
  }
  return read
}

/** v25 (save v20, SPEC V20): a going is a number, pulled into STAIR_GOING_MIN..MAX and rounded to the step; the tread is never stored. */
function stairGoing(value: unknown, path: string): number | undefined {
  return optional(value, (v) => {
    const steps = Math.round(pulledIn(number(v, path), STAIR_GOING_MIN, STAIR_GOING_MAX) / STAIR_GOING_STEP)
    const going = Math.round(steps * STAIR_GOING_STEP * 1e6) / 1e6
    return going === STAIR_TREAD ? undefined : going
  })
}

/** Since v8. A member that is gone, or already in an earlier repeat, is left out; a repeat left with none is dropped. */
function repeats(doc: Fields, house: Omit<HouseDoc, 'repeats'>, version: number): Record<Id, Repeat> {
  const taken = new Set<string>()
  const step = (value: unknown, path: string): Step3 => {
    const p = object(value, path)
    return { x: number(p.x, `${path}.x`), y: number(p.y, `${path}.y`), z: number(p.z, `${path}.z`) }
  }
  const entries = Object.entries(object(doc.repeats, 'repeats')).flatMap(([key, value]) => {
    const path = `repeats.${key}`
    const f = object(value, path)
    if (f.id !== key) fail(`${path}.id`, `"${key}"`)
    if (!Array.isArray(f.members)) fail(`${path}.members`, 'a list')
    const members = f.members.flatMap((item, i): RepeatMember[] => {
      const m = object(item, `${path}.members.${i}`)
      // v18: a furniture member only from v14, when furniture came; a v13 file naming one is refused as before.
      const kind = oneOf(m.kind, version >= 14 ? REPEAT_KINDS : REPEAT_KINDS.filter((k) => k !== 'furniture'), `${path}.members.${i}.kind`)
      if (typeof m.id !== 'string') fail(`${path}.members.${i}.id`, 'an id')
      const tag = `${kind}:${m.id}`
      if (taken.has(tag) || !Object.hasOwn(recordsOf(house, kind), m.id)) return []
      taken.add(tag)
      return [{ kind, id: m.id }]
    })
    if (members.length === 0) return []
    const count = integer(f.count, 1, REPEAT_COUNT_MAX, `${path}.count`)
    const across = optional(f.across, (v) => step(v, `${path}.across`))
    const acrossCount = optional(f.acrossCount, (v) => integer(v, 1, REPEAT_COUNT_MAX, `${path}.acrossCount`))
    if ((across === undefined) !== (acrossCount === undefined)) fail(`${path}.across`, 'set together with acrossCount')
    if (count * (acrossCount ?? 1) > REPEAT_TOTAL_MAX) fail(`${path}.count`, `at most ${REPEAT_TOTAL_MAX} copies in all`)
    const repeat: Repeat = defined({ id: key, members, along: step(f.along, `${path}.along`), count, across, acrossCount, ...shownFlags(f, path, version) })
    return [[key, repeat] as const]
  })
  return Object.fromEntries(entries)
}

function room(f: Fields, id: string, path: string, context: Context): RoomFinish {
  return {
    id,
    levelId: levelId(f, path, context),
    at: point(f.at, `${path}.at`),
    floor: finish(f.floor, floorKinds(context.version), `${path}.floor`),
    ceiling: wallFinish(f.ceiling, `${path}.ceiling`),
    ...ownPaint(f, 'edge', path, context.version),
  }
}

/**
 * v22 (since v17, SPEC v22 N1): room names, read leniently, since a name is never worth refusing a house for: a label
 * whose level is gone, whose name is not text or is empty once trimmed, whose point is not a point or whose id is not
 * its key is dropped. A name is clipped to ROOM_NAME_MAX; the point is held onto the largest lot, as furniture's is.
 */
function roomLabels(doc: Fields, { levelIds }: Context): Record<Id, RoomLabel> {
  // Not an object at all (null, an array, text): no names, rather than refusing the house.
  const all = doc.roomLabels
  if (typeof all !== 'object' || all === null || Array.isArray(all)) return {}
  const entries = Object.entries(all as Fields).flatMap(([key, value]) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return []
    const f = value as Fields
    if (f.id !== key || typeof f.levelId !== 'string' || !levelIds.has(f.levelId) || typeof f.name !== 'string') return []
    const at = f.at as Fields | null | undefined
    if (typeof at !== 'object' || at === null || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return []
    const name = roomName(f.name)
    if (!name) return []
    const half = LOT_MAX / 2
    const onLot = (v: number) => Math.min(half, Math.max(-half, v))
    const label: RoomLabel = { id: key, levelId: f.levelId, at: { x: onLot(at.x as number), z: onLot(at.z as number) }, name }
    return [[key, label] as const]
  })
  return Object.fromEntries(entries)
}

const SHAPE_HOST_KINDS = ['floor', 'roof'] as const
const SHAPE_THROUGH = ['slab', 'ceiling'] as const
const SHAPE_LEANS = ['square', 'upright'] as const

/** Sizes out of range are pulled back into it: a shape stays what it was, only within the limits. */
const shapeLength = (value: unknown, path: string) => Math.min(SHAPE_SIZE_MAX, Math.max(SHAPE_SIZE_MIN, number(value, path)))

function shapeSize(value: unknown, path: string): ShapeSize {
  const s = object(value, path)
  return { x: shapeLength(s.x, `${path}.x`), y: shapeLength(s.y, `${path}.y`), z: shapeLength(s.z, `${path}.z`) }
}

function shapeTurn(value: unknown, path: string): ShapeTurn {
  const r = object(value, path)
  return { yaw: number(r.yaw, `${path}.yaw`), pitch: number(r.pitch, `${path}.pitch`), roll: number(r.roll, `${path}.roll`) }
}

/** The wall a shape hangs on; undefined (the shape stays, free) when that wall is gone or on another level. */
function shapeAttach(value: unknown, path: string, levelId: Id, walls: Record<Id, Wall>): ShapeAttach | undefined {
  const f = object(value, path)
  if (typeof f.wallId !== 'string') fail(`${path}.wallId`, 'a text id')
  const attach: ShapeAttach = { wallId: f.wallId, offset: number(f.offset, `${path}.offset`), side: oneOf(f.side, SIDES, `${path}.side`) }
  const wall = Object.hasOwn(walls, attach.wallId) ? walls[attach.wallId] : undefined
  return wall?.levelId === levelId ? attach : undefined
}

/** v56 (save v36, SPEC v56 rules 2, 3 and 5): the paint of one slab's edge or one hole's rim; read from v36 only. */
const ownPaint = <K extends 'edge' | 'rim'>(f: Fields, key: K, path: string, version: number): Partial<Record<K, WallFinish>> =>
  version >= 36 && f[key] !== undefined ? ({ [key]: wallFinish(f[key], `${path}.${key}`) } as Partial<Record<K, WallFinish>>) : {}

/** v56: a cut's rims, by how many levels over its own; a key that is no such number, or further off than there are levels, is dropped. */
function rimsOf(value: unknown, path: string): Record<string, WallFinish> | undefined {
  const rims = Object.entries(object(value, path)).flatMap(([key, rim]) => {
    const over = Number(key)
    return Number.isInteger(over) && String(over) === key && Math.abs(over) < MAX_LEVELS ? [[key, wallFinish(rim, `${path}.${key}`)] as const] : []
  })
  return rims.length ? Object.fromEntries(rims) : undefined
}

function shape(f: Fields, id: string, levelId: Id, path: string, walls: Record<Id, Wall>, version: number): FreeShape {
  const kind = oneOf(f.kind, FREE_SHAPE_KINDS, `${path}.kind`)
  const read: FreeShape = {
    id,
    levelId,
    kind,
    mode: oneOf(f.mode, SHAPE_MODES, `${path}.mode`),
    at: point(f.at, `${path}.at`),
    lift: number(f.lift, `${path}.lift`),
    size: shapeSize(f.size, `${path}.size`),
    rotation: shapeTurn(f.rotation, `${path}.rotation`),
    finish: wallFinish(f.finish, `${path}.finish`),
    ...(version >= 36 && f.mode === 'cut' ? defined({ rims: optional(f.rims, (v) => rimsOf(v, `${path}.rims`)) }) : {}),
    ...shownFlags(f, path, version),
  }
  // v16 (since v12): the join this shape is in; settleJoins (in shapes) drops one that cannot hold.
  if (version >= 12 && f.join !== undefined) {
    if (typeof f.join !== 'string') fail(`${path}.join`, 'a text id')
    read.join = f.join
  }
  // Only a prism has an outline; any other kind's is dropped.
  if (kind === 'prism') {
    const nodes = outline(f.outline, `${path}.outline`)
    if (!isSimplePolygon(nodes)) fail(`${path}.outline`, 'an outline that does not cross itself')
    read.outline = nodes
  }
  if (f.attach !== undefined) {
    const attach = shapeAttach(f.attach, `${path}.attach`, levelId, walls)
    if (attach) read.attach = attach
  }
  // v50 (since v32): the floor or roof it belongs to; dropStaleHosts lets go of one that cannot hold it.
  if (version >= 32 && kind === 'prism' && !read.attach && f.host !== undefined) {
    const host = object(f.host, `${path}.host`)
    if (typeof host.id !== 'string') fail(`${path}.host.id`, 'a text id')
    read.host = { kind: oneOf(host.kind, SHAPE_HOST_KINDS, `${path}.host.kind`), id: host.id }
  }
  if (version >= 32 && kind === 'prism' && !read.attach && f.tip !== undefined && number(f.tip, `${path}.tip`) > 0) read.tip = f.tip as number
  // Without its roof, one through a ceiling or a cone still ends level under it (carrier letGoOfHost).
  if (version >= 32 && kind === 'prism' && !read.attach && read.mode === 'cut' && f.through !== undefined) {
    const through = oneOf(f.through, SHAPE_THROUGH, `${path}.through`)
    if (read.host || through === 'ceiling' || read.tip !== undefined) read.through = through
  }
  // v50: 0 is no curve; one too tight is held to the least there is as it is drawn (shapes/bend).
  if (version >= 32 && kind === 'prism' && f.bend !== undefined && number(f.bend, `${path}.bend`) !== 0) read.bend = f.bend as number
  if (version >= 32 && kind === 'prism' && !read.attach) {
    if (f.lean !== undefined) read.lean = oneOf(f.lean, SHAPE_LEANS, `${path}.lean`)
    if (f.open === true) read.open = true
    Object.assign(read, defined({ glass: glassOf(f.glass, `${path}.glass`, version), unit: glassUnitOf(f.unit, `${path}.unit`) }))
  }
  return read
}

/**
 * A saved shape out of its limits (SPEC v10 Q23) is pulled back in, as sizes are: its lift as heldLift says,
 * a free shape's centre on the lot (v19: the house's lot, already fitted; before v15 the 24 m lot), an attached one
 * within its wall's length.
 */
function settleShapes(doc: HouseDoc): void {
  for (const shape of Object.values(doc.shapes)) {
    // v50: one on a floor or a roof stands on that, whatever its height (settled as the house is loaded).
    if (!shape.host) shape.lift = heldLift(doc, shape)
    shape.at = clampToLot(doc, shape.at)
    if (shape.attach) shape.attach.offset = Math.min(arcLength(doc.walls[shape.attach.wallId]), Math.max(0, shape.attach.offset))
  }
}

/** v15 (since v11). A railing whose level is gone is dropped, and one with fewer than 2 points; the rest is read as a column is. */
function railings(doc: Fields, { levels, levelIds, version }: Context): Record<Id, Railing> {
  const entries = Object.entries(object(doc.railings, 'railings')).flatMap(([key, value]) => {
    const path = `railings.${key}`
    const f = object(value, path)
    if (f.id !== key) fail(`${path}.id`, `"${key}"`)
    if (typeof f.levelId !== 'string' || !levelIds.has(f.levelId)) return []
    if (!Array.isArray(f.nodes)) fail(`${path}.nodes`, 'a list of points')
    if (f.nodes.length < 2) return []
    // A parapet on a flat roof stands on the roof's top, above any platform: it may be as high as a roof of its level.
    const levelHeight = levels.find((l) => l.id === f.levelId)!.height
    // v19: the fences are read from v15 only.
    // v36: a screen is read from v22 only.
    const kind: RailingKind = oneOf(f.kind, version >= 22 ? RAILING_KINDS_V22 : version >= 15 ? RAILING_KINDS : RAILING_KINDS_V14, `${path}.kind`)
    const read: Railing = {
      id: key,
      levelId: f.levelId,
      nodes: roofNodes(f.nodes, `${path}.nodes`),
      kind,
      // A height out of range is pulled back in, as sizes are; v19: a fence's range is its own.
      height: Math.min(railingMax(kind), Math.max(RAILING_MIN, number(f.height, `${path}.height`))),
      finish: finish(f.finish, TRIM_FINISH_KINDS, `${path}.finish`),
      ...(version >= 16 ? defined({ glass: glassOf(f.glass, `${path}.glass`, version) }) : {}),
      // v36 (save v22, SPEC v36 rule 14): a screen's pattern layer, kept on any kind as its glass is; read from v22 only.
      ...(version >= 22 ? defined({ facade: optional(f.facade, (v) => facade(v, `${path}.facade`, version)) }) : {}),
      // v19: a base past its bound (a parapet pasted onto a lower level, a level lowered under one) is pulled in to it, as
      // the height is; below 0 is still refused.
      ...defined({ base: standing(f.base === undefined ? undefined : Math.min(RAILING_BASE_MAX(levelHeight), number(f.base, `${path}.base`)), `${path}.base`, RAILING_BASE_MAX(levelHeight)) }),
      ...shownFlags(f, path, version),
      // v42 (save v26, SPEC v42 R6): the edge it follows, read from v26 only; one not well formed is dropped, not refused.
      ...(version >= 26 ? defined({ along: alongOf(f.along) }) : {}),
      // v55 (save v35, SPEC v55 rules 14 and 15): its style and its colours; read from v35 only.
      ...(version >= 35
        ? defined({ style: styleOf(f.style), rail: optional(f.rail, (v) => finish(v, TRIM_FINISH_KINDS, `${path}.rail`)), picked: pickedOf(f.picked) })
        : {}),
    }
    return [[key, read] as const]
  })
  return Object.fromEntries(entries)
}

/** v48 (save v30): the followers, each well formed or dropped (readFollower); none at all is absent. v49 (save v31): a room's. */
function followers(value: unknown, version: number): Record<Id, Follower> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const read = Object.entries(value as Fields).flatMap(([key, item]) => {
    const follower = readFollower(key, item)
    return follower && (version >= 31 || !isRoomFollower(follower)) ? [[key, follower] as const] : []
  })
  return read.length > 0 ? Object.fromEntries(read) : undefined
}

/** v42 (save v26): a railing's link to a floor's or flat roof's edge, when it is well formed; anything else is none. */
function alongOf(value: unknown): RailingAlong | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { kind, id, edge } = value as Fields
  if ((kind !== 'floor' && kind !== 'roof') || typeof id !== 'string' || typeof edge !== 'number' || !Number.isInteger(edge) || edge < 0) return undefined
  return { kind, id, edge }
}

/**
 * v42 (SPEC v42 R6): links to an edge the file does not have (its part gone, a roof not flat, on another level, fewer
 * points than the edge) are dropped as the file is read. Nothing else is touched: opening a save moves nothing.
 */
function dropStaleLinks(parts: Pick<HouseDoc, 'floors' | 'roofs' | 'railings'>): void {
  for (const railing of Object.values(parts.railings)) {
    const along = railing.along
    if (!along) continue
    const part = along.kind === 'floor' ? parts.floors[along.id] : parts.roofs[along.id]
    const flat = along.kind === 'floor' || parts.roofs[along.id]?.style === 'flat'
    if (!part || !flat || part.levelId !== railing.levelId || along.edge >= part.nodes.length) delete railing.along
  }
}

/**
 * v50 (SPEC v50 rule 7): a shape whose floor or roof is not in the file or stands on another level lets go of it as the
 * file is read, and stays where it stands.
 */
function dropStaleHosts(parts: Pick<HouseDoc, 'floors' | 'roofs' | 'shapes'>): void {
  for (const shape of Object.values(parts.shapes)) {
    if (!shape.host) continue
    const { kind, id } = shape.host
    const on = kind === 'floor' ? parts.floors[id] : parts.roofs[id]
    // A prism lies on a slope tilted, on anything else level.
    const style = kind === 'roof' && on ? drawnStyle(parts.roofs[id]) : 'flat'
    if (!on || on.levelId !== shape.levelId || (style === 'flat' && !isFlat(shape))) letGoOfHost(shape)
  }
}

/** v18 (since v14): a sink or hob along a kitchen run, its place pulled into the run; anything else is dropped. */
function marks(value: unknown, width: number): FurnitureMark[] | undefined {
  if (!Array.isArray(value)) return undefined
  const read = value.flatMap((item): FurnitureMark[] => {
    if (typeof item !== 'object' || item === null) return []
    const { kind, at } = item as Fields
    if ((kind !== 'sink' && kind !== 'hob') || typeof at !== 'number' || !Number.isFinite(at)) return []
    return [{ kind, at: Math.min(width, Math.max(0, at)) }]
  })
  return read.length > 0 ? read : undefined
}

/** v52: what a plant may be grown from: a whole number of 32 bits. */
const isSeed = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 2 ** 32

/**
 * v18 (since v14), read field by field (SPEC v18 rule 2). A piece whose level is gone is dropped. Sizes out of range
 * are pulled in, as are its centre (onto the lot) and its turn (to [0, 360)). A kind this build does not know is kept,
 * and drawn as a plain box; a bad finish is dropped (the room's default is drawn).
 */
function furniture(doc: Fields, { levelIds, version }: Context): Record<Id, Furniture> {
  const entries = Object.entries(object(doc.furniture, 'furniture')).flatMap(([key, value]) => {
    const path = `furniture.${key}`
    const f = object(value, path)
    if (f.id !== key) fail(`${path}.id`, `"${key}"`)
    if (typeof f.levelId !== 'string' || !levelIds.has(f.levelId)) return []
    if (typeof f.kind !== 'string' || f.kind === '') fail(`${path}.kind`, 'the name of a kind')
    const size = (name: 'width' | 'depth' | 'height', max: number) =>
      Math.min(max, Math.max(FURNITURE_SIZE_MIN, number(f[name], `${path}.${name}`)))
    // Before v15, onto the 24 m lot as ever; from v15 onto the largest lot (the lot grows to fit it afterwards, SPEC v19 rule 4).
    const half = version < 15 ? LOT_DEFAULT / 2 : LOT_MAX / 2
    const onLot = (v: number) => Math.min(half, Math.max(-half, v))
    const at = point(f.at, `${path}.at`)
    const width = size('width', FURNITURE_SIZE_MAX)
    const base = optional(f.base, (v) => Math.min(FURNITURE_HEIGHT_MAX, Math.max(0, number(v, `${path}.base`))))
    const read: Furniture = {
      id: key,
      levelId: f.levelId,
      kind: f.kind as FurnitureKind,
      at: { x: onLot(at.x), z: onLot(at.z) },
      rotationDeg: normalDeg(number(f.rotationDeg, `${path}.rotationDeg`)),
      width,
      depth: size('depth', FURNITURE_SIZE_MAX),
      // v19: a tree's own maximum from v15; before, every kind stopped at FURNITURE_HEIGHT_MAX as it did.
      height: size('height', version < 15 ? FURNITURE_HEIGHT_MAX : furnitureHeightMax(f.kind)),
      ...defined({
        mirrored: f.mirrored === true ? (true as const) : undefined,
        base: base ? base : undefined,
        finish: finishOrUndefined(f.finish, TRIM_FINISH_KINDS),
        marks: f.kind === 'kitchen-run' ? marks(f.marks, width) : undefined,
        // v52: a plant's shape and seed; one this build does not know, or a seed that is none, is as if not said.
        shape: version >= 33 ? plantShapes(f.kind).find((shape) => shape === f.shape && shape !== firstShape(f.kind as string)) : undefined,
        seed: version >= 33 && isPlantKind(f.kind) && isSeed(f.seed) ? f.seed : undefined,
      }),
      ...shownFlags(f, path, version),
    }
    return [[key, read] as const]
  })
  return Object.fromEntries(entries)
}

/**
 * v16: a join is one id on one level (SPEC v16 rule 17). An id held on two levels is two joins: the lowest level keeps
 * it, and every level above gets a fresh id, so the two never meet again.
 */
function splitJoins(shapes: FreeShape[], levelOrder: readonly Id[]): void {
  const levelsOf = new Map<Id, Set<Id>>()
  for (const shape of shapes) {
    if (shape.join !== undefined) levelsOf.set(shape.join, (levelsOf.get(shape.join) ?? new Set<Id>()).add(shape.levelId))
  }
  const rank = (level: Id) => levelOrder.indexOf(level)
  const fresh = new Map<string, Id>()
  for (const [join, levels] of levelsOf) {
    if (levels.size < 2) continue
    const [, ...upper] = [...levels].sort((a, b) => rank(a) - rank(b))
    for (const level of upper) fresh.set(JSON.stringify([join, level]), crypto.randomUUID())
  }
  for (const shape of shapes) {
    if (shape.join === undefined) continue
    const next = fresh.get(JSON.stringify([shape.join, shape.levelId]))
    if (next !== undefined) shape.join = next
  }
}

/**
 * v16: a join is kept only where it makes a union: a cut never has one, and a join needs at least two solid members
 * on its level. Otherwise it is dropped from every shape that holds it.
 */
function settleJoins(shapes: FreeShape[]): void {
  const solids = new Map<string, number>()
  const keyOf = (shape: FreeShape) => JSON.stringify([shape.levelId, shape.join])
  for (const shape of shapes) {
    if (shape.join !== undefined && shape.mode === 'solid') solids.set(keyOf(shape), (solids.get(keyOf(shape)) ?? 0) + 1)
  }
  for (const shape of shapes) {
    if (shape.join === undefined) continue
    if (shape.mode === 'cut' || (solids.get(keyOf(shape)) ?? 0) < 2) delete shape.join
  }
}

/** Since v7. A shape whose level is gone is dropped rather than failing the whole house. */
function shapes(doc: Fields, { levelIds, version }: Context, walls: Record<Id, Wall>): Record<Id, FreeShape> {
  const entries = Object.entries(object(doc.shapes, 'shapes')).flatMap(([key, value]) => {
    const path = `shapes.${key}`
    const f = object(value, path)
    if (f.id !== key) fail(`${path}.id`, `"${key}"`)
    if (typeof f.levelId !== 'string' || !levelIds.has(f.levelId)) return []
    return [[key, shape(f, key, f.levelId, path, walls, version)] as const]
  })
  const read = Object.fromEntries(entries) as Record<Id, FreeShape>
  splitJoins(Object.values(read), [...levelIds])
  settleJoins(Object.values(read))
  return read
}

/** v19 (save v15): the lot's size; absent (and before v15) the 24 m lot; a side out of range is pulled into LOT_MIN..LOT_MAX. */
function lot(value: unknown, version: number): Lot {
  if (version < 15 || value === undefined) return { w: LOT_DEFAULT, d: LOT_DEFAULT }
  const f = object(value, 'lot')
  return { w: clampLotSide(number(f.w, 'lot.w')), d: clampLotSide(number(f.d, 'lot.d')) }
}

/** v21 (save v16): an opening's or railing's glass; absent stays absent. Its size and roughness are pulled into their limits; an unknown pattern or tint is refused. */
function glassOf(value: unknown, path: string, version: number): Glass | undefined {
  return optional(value, (v) => {
    const f = object(v, path)
    return {
      pattern: oneOf(f.pattern, GLASS_PATTERNS, `${path}.pattern`),
      size: pulledIn(number(f.size, `${path}.size`), GLASS_SIZE_MIN, GLASS_SIZE_MAX),
      tint: oneOf(f.tint, GLASS_TINTS, `${path}.tint`),
      roughness: pulledIn(number(f.roughness, `${path}.roughness`), 0, 1),
      // v24 (save v19): the block grid is read from v19 only; before it a block is ignored.
      ...(version >= 19 ? defined({ block: blockOf(f.block, `${path}.block`) }) : {}),
    }
  })
}

/** v24 (save v19, SPEC v24 G1): a glass block's width and height, and its joint, pulled into their limits; absent stays absent. */
function blockOf(value: unknown, path: string): Glass['block'] {
  return optional(value, (v) => {
    const b = object(v, path)
    return {
      w: pulledIn(number(b.w, `${path}.w`), GLASS_BLOCK_MIN, GLASS_BLOCK_MAX),
      h: pulledIn(number(b.h, `${path}.h`), GLASS_BLOCK_MIN, GLASS_BLOCK_MAX),
      joint: pulledIn(number(b.joint, `${path}.joint`), 0, GLASS_JOINT_MAX),
    }
  })
}

const pulledIn = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * v34 (save v21, SPEC v34 rule 2): an opening's glass unit. An unknown kind or anything but an object is refused; a
 * custom unit's `mm` must be a number, rounded to whole millimetres and pulled into GLASS_UNIT_MM_MIN..MAX. A preset
 * keeps only its kind. Absent stays absent.
 */
function glassUnitOf(value: unknown, path: string): GlassUnit | undefined {
  return optional(value, (v) => {
    const f = object(v, path)
    const kind = oneOf(f.kind, GLASS_UNIT_KINDS, `${path}.kind`)
    if (kind !== 'custom') return { kind }
    return { kind, mm: pulledIn(Math.round(number(f.mm, `${path}.mm`)), GLASS_UNIT_MM_MIN, GLASS_UNIT_MM_MAX) }
  })
}

/**
 * v21 (save v16): the site; absent (and before v16) the placeholder site. Latitude is held to ±LATITUDE_MAX, and north
 * is turned into [0, 360) as any bearing is.
 */
function readSite(value: unknown, version: number): Site {
  if (version < 16 || value === undefined) return { ...DEFAULT_SITE }
  const f = object(value, 'site')
  const site: Site = {
    latitude: pulledIn(number(f.latitude, 'site.latitude'), -LATITUDE_MAX, LATITUDE_MAX),
    north: normalDeg(number(f.north, 'site.north')),
  }
  const context = version >= 18 ? streetContextOf(f.context, version) : undefined
  if (context) site.context = context
  return site
}

const STREET_SIDES: readonly StreetSide[] = ['top', 'right', 'bottom', 'left']
const SEED_MAX = 2 ** 31 - 1

/**
 * v23 (save v18): the site's street context, or undefined when there is none or it is not one (SPEC v23 X1). A bad
 * context is dropped, never refused: the street is a backdrop, and the house and the rest of the site still load.
 * v45 (save v27), v53 (save v34): its style (savedStyle).
 */
function streetContextOf(value: unknown, version: number): StreetContext | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { streets, seed, wind, style, hex } = value as Record<string, unknown>
  if (!Array.isArray(streets) || streets.length < 1 || streets.length > 2) return undefined
  if (!streets.every((s): s is StreetSide => STREET_SIDES.includes(s as StreetSide))) return undefined
  if (new Set(streets).size !== streets.length) return undefined
  if (typeof seed !== 'number' || !Number.isFinite(seed) || typeof wind !== 'number' || !Number.isFinite(wind)) return undefined
  const context: StreetContext = { streets: [...streets], seed: pulledIn(Math.round(seed), 0, SEED_MAX), wind: normalDeg(wind) }
  // v47 (save v29, SPEC v47 rule 2): stored only while off
  if (version >= 29 && hex === false) context.hex = false
  return withStyle(context, savedStyle(style, version))
}

function customColors(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > CUSTOM_COLORS_MAX)
    fail('customColors', `a list of at most ${CUSTOM_COLORS_MAX} colours`)
  return value.map((item, i) => {
    if (!isColorRef(item) || !item.startsWith('#')) fail(`customColors.${i}`, 'a colour as #rrggbb')
    return item
  })
}

/**
 * Reads a version 1 to 7 document; older ones come back as version 7, looking the same, except that
 * since v5 each upper level stands a slab higher. Since v6 a roof has an overhang per edge and a
 * pitch for each gable slope; older roofs have the one overhang on every edge and one pitch.
 * Since v7 there are free shapes; older houses have none. Since v10 (SPEC v14) an object can be hidden or locked.
 * Since v12 (SPEC v16) openings have shapes and rises, walls facades, and shapes joins; older ones have none.
 * Since v13 (SPEC v17) roofs have a ceiling, beams, a mansard break and dormers, and walls a low height; older ones have none.
 * Since v14 (SPEC v18) there is furniture; older houses have none.
 * Since v15 (SPEC v19) the lot has a size, floors may have bulges, and there are ground finishes, fences and plants;
 * older houses have the 24 m lot and none of them.
 * Since v16 (SPEC v21) openings and railings may have glass, and the house a site; older ones have none.
 * Since v17 (SPEC v22) rooms may have names; older houses have none.
 * Since v18 (SPEC v23) the site may have a street context; older houses have none.
 * Since v20 (SPEC v25) an opening may be fixed or sliding glass, and a stair may have a going; older ones have neither.
 * Since v21 (SPEC v34) an opening may have a glass unit; older ones have Thin glass.
 * Since v22 (SPEC v36) a facade layer may be a pattern, and a railing a screen; older ones are neither.
 * Since v35 (SPEC v55) a stair may have a list of landings, and a stair or railing a style; older ones have neither.
 * Since v36 (SPEC v56) a slab's edge and a hole's rim may have a paint of their own; older ones wear the level's, or what
 * they wear without one.
 */
function readDoc(value: unknown): HouseDoc {
  const doc = object(value, 'The file')
  fileVersion = typeof doc.version === 'number' ? doc.version : 0
  try {
    return readDocFields(doc)
  } finally {
    fileVersion = 0
  }
}

function readDocFields(doc: Fields): HouseDoc {
  const version = doc.version
  if (
    version !== 1 &&
    version !== 2 &&
    version !== 3 &&
    version !== 4 &&
    version !== 5 &&
    version !== 6 &&
    version !== 7 &&
    version !== 8 &&
    version !== 9 &&
    version !== 10 &&
    version !== 11 &&
    version !== 12 &&
    version !== 13 &&
    version !== 14 &&
    version !== 15 &&
    version !== 16 &&
    version !== 17 &&
    version !== 18 &&
    version !== 19 &&
    version !== 20 &&
    version !== 21 &&
    version !== 22 &&
    version !== 23 &&
    version !== 24 &&
    version !== 25 &&
    version !== 26 &&
    version !== 27 &&
    version !== 28 &&
    version !== 29 &&
    version !== 30 &&
    version !== 31 &&
    version !== 32 &&
    version !== 33 &&
    version !== 34 &&
    version !== 35 &&
    version !== 36
  )
    fail('version', '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35 or 36')
  // v19: the lot first, so that whatever is clamped to it reads the house's own (SPEC v19 rule 4).
  const savedLot = lot(doc.lot, version)
  const savedSite = readSite(doc.site, version)
  const docLevels = levels(doc.levels, version)
  // v13: the levels go up in order of their base, never two at one height.
  docLevels.forEach((level, i) => {
    // At least LEVEL_GAP_MIN over it (rule 6); a stacked level is always far higher.
    if (i > 0 && levelBase({ levels: docLevels }, level.id) < levelBase({ levels: docLevels }, docLevels[i - 1].id) + LEVEL_GAP_MIN - 1e-9)
      fail(`levels.${i}.base`, `at least ${LEVEL_GAP_MIN} m higher than the level before it`)
  })
  const context: Context = {
    version,
    levels: docLevels,
    levelIds: new Set(docLevels.map((level) => level.id)),
  }
  const read =
    <T>(reader: (f: Fields, id: string, path: string, context: Context) => T) =>
    (f: Fields, id: string, path: string) =>
      reader(f, id, path, context)
  const walls = collection(doc, 'walls', read(wall))
  const openings = collection(doc, 'openings', (f, id, path): Opening => {
    const { wallId } = f
    if (typeof wallId !== 'string' || !Object.hasOwn(walls, wallId)) fail(`${path}.wallId`, 'the id of a wall')
    const spec = openingSpec(f, path, version)
    return {
      id,
      wallId,
      offset: number(f.offset, `${path}.offset`),
      flip: boolean(f.flip, `${path}.flip`),
      ...spec,
      frame: version >= 5 ? finish(f.frame, TRIM_FINISH_KINDS, `${path}.frame`) : DEFAULT_FINISH.frame(spec.style),
      leaf: version >= 5 ? finish(f.leaf, TRIM_FINISH_KINDS, `${path}.leaf`) : DEFAULT_FINISH.leaf(),
      ...(version >= 8 ? defined({ depth: optional(f.depth, (v) => oneOf(v, OPENING_DEPTHS, `${path}.depth`)) }) : {}),
      ...(version >= 16 ? defined({ glass: glassOf(f.glass, `${path}.glass`, version) }) : {}),
      // v25 (save v20, SPEC V5): fixed or sliding glass; read from v20 only.
      ...(version >= 20 ? defined({ glazing: optional(f.glazing, (v) => oneOf(v, GLAZINGS, `${path}.glazing`)) }) : {}),
      // v34 (save v21, SPEC v34 rule 2): the glass unit; read from v21 only.
      ...(version >= 21 ? defined({ unit: glassUnitOf(f.unit, `${path}.unit`) }) : {}),
      ...shownFlags(f, path, version),
    }
  })
  // v17: a low wall is never lower than an opening's head on it; pulled up to its level's height, it is a full wall.
  for (const opening of Object.values(openings)) {
    const wall = walls[opening.wallId]
    if (wall.low === undefined) continue
    const head = (wall.base ?? 0) + opening.sill + opening.height
    if (head <= wall.low) continue
    const level = docLevels.find((l) => l.id === wall.levelId)!
    if (head >= level.height - 1e-9) delete wall.low
    else wall.low = Math.round(head * 1e6) / 1e6
  }
  const parts: Omit<HouseDoc, 'repeats'> = {
    // v36 (save v22): pattern facades and screens; v38 (save v23): wraps round corners; v39 (save v24): curved voids;
    // v40 (save v25): catalog textures; v42 (save v26): railings linked to an edge; v45 (save v27): the street's style; v46 (save v28): Smooth points, Smooth blend, Roundness;
    // v47 (save v29): hex tiling; v48 (save v30): followers; v49 (save v31): roofs and floors that follow a room;
    // v50 (save v32): shapes the knife made on a drawn floor or a roof; v52 (save v33): plants' shapes and seeds, hedges.
    // v53 (save v34): the four kinds of street; v55 (save v35): stairs of any number of landings, and finished styles; v56
    // (save v36): the edges of single slabs and the rims of single holes.
    version: 36,
    levels: docLevels,
    site: savedSite,
    walls,
    openings,
    floors: collection(doc, 'floors', read(floor)),
    roofs: collection(doc, 'roofs', read(roof)),
    columns: version === 1 ? {} : collection(doc, 'columns', read(column)),
    stairs: version < 3 ? {} : collection(doc, 'stairs', read(stair)),
    voids: version < 4 ? {} : collection(doc, 'voids', read(voidShape)),
    rooms: version < 5 ? {} : collection(doc, 'rooms', read(room)),
    roomLabels: version < 17 ? {} : roomLabels(doc, context),
    shapes: version < 7 ? {} : shapes(doc, context, walls),
    railings: version < 11 ? {} : railings(doc, context),
    furniture: version < 14 ? {} : furniture(doc, context),
    customColors: version < 5 ? [] : customColors(doc.customColors),
    lot: savedLot,
    ...(version >= 30 ? defined({ followers: followers(doc.followers, version) }) : {}),
  }
  dropStaleLinks(parts)
  dropStaleHosts(parts)
  // v48 (SPEC v48 rule 1): after the parts, so a follower's source and parts are judged as the file has them.
  dropStaleFollowers(parts)
  const house: HouseDoc = { ...parts, repeats: version < 8 ? {} : repeats(doc, parts, version) }
  // v19: a file before v15 loads exactly as it did: on the 24 m lot, with the old clamps, never fitted. From v15,
  // loading never moves an object because of the lot: a side a measured point lies past grows to hold it (up to
  // LOT_MAX), and only then are free shapes' centres held to it (to ±30 m at most, as furniture's are when read).
  if (version >= 15) house.lot = fittedLot(house, savedLot)
  settleShapes(house)
  return house
}

/** A valid document (unknown fields dropped), or an Error saying what is wrong. */
export function parseDoc(json: string): HouseDoc | Error {
  const file = parseFile(json)
  return file instanceof Error ? file : file.doc
}

/** parseDoc, with the version the file was saved at (the doc is always at the current one). */
export function parseFile(json: string): { doc: HouseDoc; version: number } | Error {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return new Error('The file is not valid JSON')
  }
  try {
    const doc = readDoc(value)
    return { doc, version: (value as { version: number }).version }
  } catch (error) {
    return error as Error
  }
}

/** v42 (SPEC v42 O2): the undo step an older save's points moved onto wall lines make. */
export const ONTO_WALL_LINES = 'Points onto wall lines'

/**
 * v42 (SPEC v42 O1, O2): a house saved before v26 has just been loaded: its points in reach of a wall line move onto
 * it, as one undo step, and a message says how many (with Undo, while that step is the last). Whether it is stored is
 * the caller's: opening writes nothing, an import is stored as it opens.
 */
function settleOlder(version: number): void {
  if (version >= 26) return
  const house = useHouse.getState()
  // Counted on a copy first: a commit with nothing to move could still make a step of what followEdges or settleWraps
  // tidy, and opening makes no step but this one.
  const count = pointsOntoWallLines(structuredClone(house.doc)).length
  if (count === 0) return
  house.commit(ONTO_WALL_LINES, (draft) => void pointsOntoWallLines(draft))
  // This step itself, not any step of that name: a message left from another project's move must not undo this one.
  const step = useHouse.getState().past.at(-1)
  if (step?.label !== ONTO_WALL_LINES) return
  useUI.getState().toast(`${count} point${count === 1 ? '' : 's'} moved onto wall lines`, {
    label: 'Undo',
    run: () => {
      if (useHouse.getState().past.at(-1) === step) useHouse.getState().undo()
    },
  })
}

/**
 * The house as a file holds it (SPEC v21 rule 3): the default glass and the default site are left out, as the saves
 * before v16 had none. Everything else is written as it is.
 */
export function docText(doc: HouseDoc, space?: number): string {
  const omitted = (item: { glass?: Glass }) => {
    if (!item.glass || !sameGlass(item.glass, DEFAULT_GLASS)) return item
    const copy = { ...item }
    delete copy.glass
    return copy
  }
  // v38 (SPEC v38 rule 12): only a wall's face is in a wrap; a screen's layer never carries one.
  const unwrapped = (item: Railing) => {
    if (!item.facade?.wrap) return item
    const facade = { ...item.facade }
    delete facade.wrap
    return { ...item, facade }
  }
  const sameSite = doc.site.latitude === DEFAULT_SITE.latitude && doc.site.north === DEFAULT_SITE.north && !doc.site.context
  return JSON.stringify(
    {
      ...doc,
      site: sameSite ? undefined : doc.site,
      openings: Object.fromEntries(Object.entries(doc.openings).map(([id, item]) => [id, omitted(item)])),
      railings: Object.fromEntries(Object.entries(doc.railings).map(([id, item]) => [id, omitted(unwrapped(item))])),
      // v48 (SPEC v48 rule 1): written only while there is one.
      followers: doc.followers && Object.keys(doc.followers).length > 0 ? doc.followers : undefined,
    },
    null,
    space,
  )
}

const sameGlass = (a: Glass, b: Glass) =>
  a.pattern === b.pattern && a.size === b.size && a.tint === b.tint && a.roughness === b.roughness && sameBlock(a.block, b.block)

/** v24: a glass with a block is not the default glass; two blocks are the same when all three numbers are. */
const sameBlock = (a: Glass['block'], b: Glass['block']) =>
  a === undefined || b === undefined ? a === b : a.w === b.w && a.h === b.h && a.joint === b.joint

// Autosave, per project (SPEC v22 22a).

/** localStorage as autosave needs it. removeItem and keys are needed only by the Projects menu (delete, and finding keys). */
type DocStorage = ProjectStorage
/** sessionStorage: which project this tab has open. */
type TabStorage = Pick<Storage, 'getItem' | 'setItem'>

/**
 * A saved house this build cannot read is copied aside before anything can save over it. Each project has its own copy
 * key (project 1 the one it always had). A copy already there is never replaced: a different unreadable text is kept
 * beside it, under '<copy key>:<time>'. True when the text is now kept (written now, or already there); false when
 * storage refused, so the house text is still its only copy.
 */
function keepUnreadable(storage: DocStorage, saved: string, id = FIRST_PROJECT_ID): boolean {
  try {
    const key = unreadableKey(id)
    const kept = storage.getItem(key)
    if (kept === null || kept === '') storage.setItem(key, saved)
    else if (kept !== saved && !keptBeside(storage, key, saved)) storage.setItem(freeKeyBeside(storage, key), saved)
    return true
  } catch {
    return false
  }
}

/** True when this text is already kept beside the first copy (so a reload does not add the same copy again). */
function keptBeside(storage: DocStorage, key: string, saved: string): boolean {
  const keys = storage.keys?.() ?? []
  return keys.some((one) => one.startsWith(`${key}:`) && storage.getItem(one) === saved)
}

/** '<copy key>:<time>', or with '-2', '-3'... when that key is taken in the same millisecond. */
function freeKeyBeside(storage: DocStorage, key: string): string {
  const base = `${key}:${Date.now()}`
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`
    if (storage.getItem(candidate) === null) return candidate
  }
}

const SAVE_FAILED = 'Could not save the house in this browser'
const NOT_SWITCHED = 'Not switched: this project could not be saved. Export it first.'
const HELD = 'Saved house could not be read; changes are not saved until it is exported or deleted'

/** The message for a list change that threw: a newer build's list, or a full or blocked storage. */
function listChangeFailed(error: unknown): void {
  useUI.getState().toast(error instanceof NewerIndexError ? error.message : SAVE_FAILED)
}

/** This tab's running autosave: what the Projects menu needs to switch projects safely. */
interface Persistence {
  storage: DocStorage
  /** Writes the unsaved change now, if there is one. True when nothing is left unsaved after it. */
  flush: () => boolean
  /** True while saving is held: the open project's unreadable text could not be copied aside (see initPersistence). */
  held: () => boolean
  /** Puts a project's house on screen as this tab's open project, without saving it. */
  show: (row: ProjectRow, doc: HouseDoc, version?: number) => void
}
let persistence: Persistence | null = null
/**
 * The project this tab has open (P3). Kept here, per tab, and in sessionStorage for a reload; never a shared "active"
 * key, so two tabs on two projects each save to their own.
 */
let openRow: ProjectRow | null = null

/** The open project's id; null before persistence starts (and always in ?ref= mode). */
export const openProjectId = (): string | null => openRow?.id ?? null

/** Fills the Projects menu's list from storage. */
function publish(storage: DocStorage): void {
  try {
    useProjects.setState({ projects: readIndex(storage).projects, openId: openRow?.id ?? null })
  } catch {
    useProjects.setState({ projects: openRow ? [openRow] : [], openId: openRow?.id ?? null })
  }
}

/**
 * Loads this tab's project (the one it had open, else the one changed last), then saves 300 ms after every change, to
 * that project's key. Call once, before the first render. Returns a function that stops saving.
 * Project 1 behaves as the single house did before v22: same key, same unreadable copy, nothing written at start.
 */
export function initPersistence(storage: DocStorage, tab?: TabStorage): () => void {
  let row: ProjectRow = { id: FIRST_PROJECT_ID, name: FIRST_PROJECT_NAME, key: projectKey(FIRST_PROJECT_ID), changed: 0 }
  // Set by every change, cleared only by a write that went through: a failed save is retried, and blocks a switch.
  let unsaved = false
  // The open project's text is unreadable and could not be copied aside: it is its only copy, so nothing is written
  // over it in this tab. The empty lot on screen stays unsaved (switching away is refused, as for any unsaved house)
  // until the project is deleted; Export keeps what is drawn on it.
  let held = false
  try {
    row = startingProject(readIndex(storage), readTab(tab))
    const saved = storage.getItem(row.key)
    if (saved !== null) {
      const file = parseFile(saved)
      if (file instanceof Error) {
        if (keepUnreadable(storage, saved, row.id)) useUI.getState().toast('Saved house could not be read: a copy was kept')
        else {
          held = true
          unsaved = true
          useUI.getState().toast(HELD)
        }
      } else {
        useHouse.getState().load(file.doc)
        // Before saving starts (below), so the move is not written: opening is not an edit.
        settleOlder(file.version)
      }
    }
  } catch {
    // Reading storage can itself throw, e.g. when the browser blocks it.
    useUI.getState().toast('Saved house could not be read')
  }
  openRow = row
  rememberTab(tab, row.id)

  let timer: ReturnType<typeof setTimeout> | undefined
  const write = () => {
    clearTimeout(timer)
    timer = undefined
    const open = openRow
    if (!open || held) return
    try {
      if (import.meta.env.DEV) assertNoVirtual(useHouse.getState().doc)
      storage.setItem(keyOfOpen(storage, open), docText(useHouse.getState().doc))
    } catch {
      // P6: the house stays on screen, the stored copy as it was, and the index is not told of a save that failed.
      // It stays unsaved: the next change or flush tries again, and no switch drops it.
      useUI.getState().toast(SAVE_FAILED)
      return
    }
    unsaved = false
    try {
      touch(storage, open.id, Date.now(), open)
    } catch {
      // The house is saved; only its "changed" time in the list is behind. The next save tries again.
    }
    publish(storage)
  }
  const unsubscribe = useHouse.subscribe((state, previous) => {
    if (state.doc === previous.doc) return
    unsaved = true
    clearTimeout(timer)
    timer = setTimeout(write, AUTOSAVE_DELAY_MS)
  })
  // A reload inside the debounce window must not lose the last change; a switch must not drop an unsaved one.
  const flush = (): boolean => {
    if (timer !== undefined || unsaved) write()
    return !unsaved
  }
  globalThis.addEventListener?.('pagehide', flush)
  // Another tab changed the list (a new project, a rename): show it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === PROJECTS_KEY || event.key === null) publish(storage)
  }
  globalThis.addEventListener?.('storage', onStorage)

  persistence = {
    storage,
    flush,
    held: () => held,
    show: (next, doc, version = 30) => {
      openRow = next
      rememberTab(tab, next.id)
      useHouse.getState().load(doc)
      settleOlder(version)
      // Opening is not an edit: the loaded house is not written back (its stored text stays as it is), nor is an older
      // save's move onto its wall lines.
      clearTimeout(timer)
      timer = undefined
      unsaved = false
      held = false
      publish(storage)
    },
  }
  publish(storage)

  return () => {
    clearTimeout(timer)
    unsubscribe()
    globalThis.removeEventListener?.('pagehide', flush)
    globalThis.removeEventListener?.('storage', onStorage)
    persistence = null
    openRow = null
  }
}

function readTab(tab?: TabStorage): string | null {
  try {
    return tab?.getItem(OPEN_PROJECT_KEY) ?? null
  } catch {
    return null
  }
}

function rememberTab(tab: TabStorage | undefined, id: string): void {
  try {
    tab?.setItem(OPEN_PROJECT_KEY, id)
  } catch {
    // Without sessionStorage a reload opens the project changed last; the id in memory still holds.
  }
}

/** The key a save goes to: read from this project's index row by id, every time (P3). */
function keyOfOpen(storage: DocStorage, open: ProjectRow): string {
  let row: ProjectRow | undefined
  try {
    row = readIndex(storage).projects.find((one) => one.id === open.id)
  } catch {
    row = undefined
  }
  return row?.key ?? projectKey(open.id)
}

// The Projects menu (SPEC v22 P4, P5). Each does nothing without persistence (tests, ?ref= mode).

/**
 * Opens another project in this tab: the unsaved change of the open one is written first, then the other is loaded and
 * undo cleared. When that write fails the tab stays where it was (the change would be lost). An unreadable house is
 * copied aside and this tab stays where it was. True when it opened.
 */
export const openProject = (id: string): boolean => openOther(id, false)

/** openProject; `leavingHeld`: the open project is being deleted, so its held (unsavable) house may be left behind. */
function openOther(id: string, leavingHeld: boolean): boolean {
  const run = persistence
  if (!run) return false
  const { toast } = useUI.getState()
  if (!run.flush() && !(leavingHeld && run.held())) {
    toast(NOT_SWITCHED)
    return false
  }
  let row: ProjectRow | undefined
  let text: string | null
  try {
    row = readIndex(run.storage).projects.find((one) => one.id === id)
    if (!row) {
      toast('That project is no longer there')
      publish(run.storage)
      return false
    }
    text = run.storage.getItem(row.key)
  } catch {
    toast('The project could not be read')
    return false
  }
  // A project never saved yet (project 1 on a first run) is an empty lot.
  const file = text === null ? { doc: emptyDoc(), version: 31 } : parseFile(text)
  if (file instanceof Error) {
    toast(keepUnreadable(run.storage, text!, row.id) ? `"${row.name}" could not be read: a copy was kept` : `"${row.name}" could not be read`)
    return false
  }
  run.show(row, file.doc, file.version)
  return true
}

/** A name not yet in the list: "Project 2", "Project 3"... */
function nextName(projects: readonly ProjectRow[], base = 'Project'): string {
  for (let n = projects.length + 1; ; n++) {
    const name = `${base} ${n}`
    if (!projects.some((row) => row.name === name)) return name
  }
}

/** A challenge's name (SPEC v23 D2): "Challenge 1", then the lowest n that no project is already called "Challenge n". */
function nextChallengeName(projects: readonly ProjectRow[]): string {
  for (let n = 1; ; n++) {
    const name = `Challenge ${n}`
    if (!projects.some((row) => row.name === name)) return name
  }
}

/**
 * A new project holding `doc`, opened in this tab. The name is worked out from the list of projects here, inside the
 * guarded path, since reading storage can throw. False (with the message) when it could not be stored.
 */
function createAndOpen(name: (projects: readonly ProjectRow[]) => string, doc: HouseDoc): boolean {
  const run = persistence
  if (!run) return false
  if (!run.flush()) {
    useUI.getState().toast(NOT_SWITCHED)
    return false
  }
  try {
    const row = createProject(run.storage, name(readIndex(run.storage).projects), docText(doc))
    run.show(row, doc)
    return true
  } catch (error) {
    listChangeFailed(error)
    publish(run.storage)
    return false
  }
}

/** New: an empty lot, opened in this tab. */
export const newProject = (): boolean => createAndOpen(nextName, emptyDoc())

/** New challenge (SPEC v23 D2): a new project with a seeded street and wind, opened here, with its brief shown. */
export function newChallenge(): boolean {
  const run = persistence
  if (!run) return false
  const opened = createAndOpen(nextChallengeName, challengeDoc())
  if (opened) showBrief()
  return opened
}

export function renameOne(id: string, name: string): boolean {
  const run = persistence
  if (!run) return false
  try {
    const done = renameProject(run.storage, id, name)
    if (done && openRow?.id === id) openRow = { ...openRow, name: cleanName(name)! }
    return done
  } catch (error) {
    listChangeFailed(error)
    return false
  } finally {
    publish(run.storage)
  }
}

/** Duplicate: a copy of the stored house (the open one's last change written first), listed after it; this tab stays. */
export function duplicateOne(id: string): boolean {
  const run = persistence
  if (!run) return false
  // A copy of the stored text would silently miss the edit a failed save left on screen.
  if (openRow?.id === id && !run.flush()) {
    useUI.getState().toast('Not duplicated: this project could not be saved. Export it first.')
    return false
  }
  const fallback = docText(openRow?.id === id ? useHouse.getState().doc : emptyDoc())
  try {
    return duplicateProject(run.storage, id, fallback) !== null
  } catch (error) {
    listChangeFailed(error)
    return false
  } finally {
    publish(run.storage)
  }
}

/**
 * Delete, after the confirm that named the project (`confirmedName`). Everything that could refuse it is checked first;
 * only then does deleting the open project open the one changed last of the others; when that cannot be opened nothing
 * is deleted.
 */
export function deleteOne(id: string, confirmedName: string): boolean {
  const run = persistence
  if (!run) return false
  const { toast } = useUI.getState()
  const refusedWith = (refused: ReturnType<typeof deleteRefusal>) => {
    if (refused === 'last') toast('The last project cannot be deleted')
    // Renamed in another tab since the confirm: the name the user agreed to is not this project's any more.
    if (refused === 'unconfirmed') toast('Not deleted: the project was renamed meanwhile')
  }
  try {
    const index = readIndex(run.storage)
    if (indexIsNewer(run.storage)) throw new NewerIndexError()
    const before = deleteRefusal(index, id, confirmedName)
    if (before) {
      refusedWith(before)
      return false
    }
    if (openRow?.id === id) {
      const others = index.projects.filter((row) => row.id !== id)
      if (!openOther(startingProject({ version: 1, projects: others }, null).id, true)) return false
    }
    // Checked again: another tab may have changed the list since.
    const refused = deleteProject(run.storage, id, confirmedName)
    refusedWith(refused)
    // v22 (SPEC v22 22c, I2): the deleted project's reference pictures go with it.
    if (refused === null) void forgetProjectImages(id)
    return refused === null
  } catch (error) {
    listChangeFailed(error)
    return false
  } finally {
    publish(run.storage)
  }
}

// Export and import.

export function exportDoc(): void {
  if (import.meta.env.DEV) assertNoVirtual(useHouse.getState().doc)
  const json = docText(useHouse.getState().doc, 2)
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'house.json'
  link.click()
  // Revoking in the same task can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url))
}

/**
 * Import (SPEC v22 P5): the file opens as a NEW project named from the file name, and the open project is left as it
 * is. Without persistence (?ref= mode, tests) it replaces the house on screen, as before v22.
 */
export async function importFile(file: Blob): Promise<boolean> {
  const { toast } = useUI.getState()
  let text: string
  try {
    text = await file.text()
  } catch {
    toast('The file could not be read')
    return false
  }
  const read = parseFile(text)
  if (read instanceof Error) {
    toast(`Import failed: ${read.message}`)
    return false
  }
  if (!persistence) {
    useHouse.getState().load(read.doc)
    toast('House imported')
    return true
  }
  if (!createAndOpen(() => importName(file), read.doc)) return false
  toast('House imported')
  // v42 (SPEC v42 O2): an import is stored as it opens, so its move is too, now rather than at the autosave's delay
  // (the old points were stored a moment ago; a tab closed before the autosave would keep them, never moved again).
  settleOlder(read.version)
  persistence?.flush()
  return true
}

/** "porch.json" gives "porch"; a file with no name, "Imported house". */
export function importName(file: Blob): string {
  const name = 'name' in file && typeof file.name === 'string' ? file.name : ''
  return cleanName(name.replace(/\.json$/i, '')) ?? 'Imported house'
}
