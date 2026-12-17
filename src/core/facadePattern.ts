// v36 (SPEC v36 rules 3 and 5): a pattern facade's data apart from its drawing: its limits, its default, and how it
// travels when its wall is split or healed. Pure: no React, no three.
import {
  CELL_PART_KINDS,
  CELL_PARTS_MAX,
  FACADE_DRIVER_KINDS,
  FACADE_EASES,
  FACADE_MATERIAL_KINDS,
  FACADE_PATTERN as L,
  FACADE_RULE_PROPERTIES,
} from './constants'
import type { CellPart, Facade, FacadeDriver, FacadePattern, FacadeRule, Side, Vec2 } from './types'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const within = (value: number, range: { min: number; max: number }) => clamp(value, range.min, range.max)
/** Degrees into (-180, 180]; an angle already there is kept exactly. */
const angle = (degrees: number) => {
  const turned = degrees % 360
  return turned > 180 ? turned - 360 : turned <= -180 ? turned + 360 : turned
}
/** A fraction into [0, 1); one already there is kept exactly. */
const fraction = (value: number) => {
  const part = value % 1
  const kept = part < 0 ? part + 1 : part
  return kept >= 1 ? 0 : kept
}
const offsetPoint = (p: Vec2): Vec2 => ({ x: within(p.x, L.partOffset), z: within(p.z, L.partOffset) })

/** A plain brick (SPEC v36 rule 3's default): one 215 × 65 × 100 mm box in a 240 × 75 mm cell, stretched, half bond. */
export function defaultPattern(): FacadePattern {
  return {
    cell: {
      w: 0.24,
      h: 0.075,
      d: 0.1,
      parts: [{ kind: 'box', x: 0, y: 0, z: 0.05, sx: 0.215, sy: 0.065, sz: 0.1, pitch: 0, yaw: 0, roll: 0, material: { kind: 'brick', color: '#b5603c' } }],
    },
    fit: 'stretch',
    countX: L.count.default,
    countY: L.count.default,
    jointX: L.joint.default,
    jointY: L.joint.default,
    rowOffset: 0.5,
    colOffset: 0,
    offsetX: L.offset.default,
    offsetY: L.offset.default,
    atOpenings: 'skip',
    rules: [],
  }
}

/**
 * An image driver's bytes, one per pixel row by row from the top, or null when its data does not decode to exactly
 * width × height bytes or its size is outside 1..64 a side.
 */
export function imageBytes(driver: { data: string; width: number; height: number }): Uint8Array | null {
  const { width, height } = driver
  const side = (n: number) => Number.isInteger(n) && n >= L.image.min && n <= L.image.max
  if (!side(width) || !side(height)) return null
  let text: string
  try {
    text = atob(driver.data)
  } catch {
    return null
  }
  if (text.length !== width * height) return null
  return Uint8Array.from(text, (c) => c.charCodeAt(0))
}

/** A part held within its limits, or null when it cannot be one (a bad kind or material, a prism with no outline). */
function partLimits(part: CellPart): CellPart | null {
  if (!CELL_PART_KINDS.includes(part.kind) || !FACADE_MATERIAL_KINDS.includes(part.material?.kind)) return null
  const kept: CellPart = {
    kind: part.kind,
    x: within(part.x, L.partOffset),
    y: within(part.y, L.partOffset),
    z: within(part.z, L.partOffset),
    sx: within(part.sx, L.partSize),
    sy: within(part.sy, L.partSize),
    sz: within(part.sz, L.partSize),
    pitch: angle(part.pitch),
    yaw: angle(part.yaw),
    roll: angle(part.roll),
    material: { kind: part.material.kind, color: part.material.color },
  }
  if (part.kind === 'prism') {
    if (!part.outline || part.outline.length < 3) return null
    kept.outline = part.outline.map(offsetPoint)
  }
  if (part.kind === 'panel' && part.holes) {
    kept.holes = {
      shape: part.holes.shape === 'square' ? 'square' : 'round',
      pitch: within(part.holes.pitch, L.holePitch),
      open: within(part.holes.open, L.holeOpen),
    }
  }
  return kept
}

/** A driver held within its limits, or null when it cannot be one (a bad kind, a curve of under 2 points, a bad image). */
function driverLimits(driver: FacadeDriver): FacadeDriver | null {
  switch (driver.kind) {
    case 'constant':
      return { kind: 'constant', value: clamp(driver.value, 0, 1) }
    case 'wave':
      return { kind: 'wave', direction: angle(driver.direction), length: within(driver.length, L.waveLength), phase: fraction(driver.phase) }
    case 'point':
      return { kind: 'point', x: driver.x, y: driver.y, radius: within(driver.radius, L.radius) }
    case 'curve':
      if (driver.points.length < 2) return null
      return { kind: 'curve', points: driver.points.map((p) => ({ x: p.x, z: p.z })), radius: within(driver.radius, L.radius) }
    case 'noise':
      return { kind: 'noise', scale: within(driver.scale, L.noiseScale), seed: Math.round(within(driver.seed, L.seed)) }
    case 'height':
      return { kind: 'height' }
    case 'openings':
      return { kind: 'openings', radius: within(driver.radius, L.radius) }
    case 'image':
      return imageBytes(driver) ? { kind: 'image', data: driver.data, width: driver.width, height: driver.height } : null
    default:
      return null
  }
}

/** A rule held within its limits (min and max by its property), or null when its property, ease or driver is bad. */
function ruleLimits(rule: FacadeRule): FacadeRule | null {
  if (!FACADE_RULE_PROPERTIES.includes(rule.property) || !FACADE_EASES.includes(rule.ease)) return null
  if (!FACADE_DRIVER_KINDS.includes(rule.driver?.kind)) return null
  const driver = driverLimits(rule.driver)
  if (!driver) return null
  const range = L.rule[rule.property]
  return { property: rule.property, driver, min: within(rule.min, range), max: within(rule.max, range), ease: rule.ease }
}

/**
 * A pattern with every number pulled into its limits (SPEC v36 rule 3): a part or rule that cannot be one is dropped,
 * never the pattern; parts past CELL_PARTS_MAX are dropped; a band's corners are put in order.
 */
export function patternLimits(pattern: FacadePattern): FacadePattern {
  const { cell } = pattern
  const kept: FacadePattern = {
    cell: {
      w: within(cell.w, L.cellW),
      h: within(cell.h, L.cellH),
      d: within(cell.d, L.cellD),
      parts: cell.parts.flatMap((part) => partLimits(part) ?? []).slice(0, CELL_PARTS_MAX),
    },
    fit: pattern.fit === 'fixed' || pattern.fit === 'count' ? pattern.fit : 'stretch',
    countX: Math.round(within(pattern.countX, L.count)),
    countY: Math.round(within(pattern.countY, L.count)),
    jointX: within(pattern.jointX, L.joint),
    jointY: within(pattern.jointY, L.joint),
    rowOffset: within(pattern.rowOffset, L.stagger),
    colOffset: within(pattern.colOffset, L.stagger),
    offsetX: within(pattern.offsetX, L.offset),
    offsetY: within(pattern.offsetY, L.offset),
    atOpenings: pattern.atOpenings === 'cut' ? 'cut' : 'skip',
    rules: pattern.rules.flatMap((rule) => ruleLimits(rule) ?? []),
  }
  if (pattern.band) {
    const { x0, x1, y0, y1 } = pattern.band
    kept.band = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1) }
  }
  if (pattern.preset !== undefined) kept.preset = pattern.preset
  return kept
}

/**
 * The pattern measured from a start `by` metres further along its face (SPEC v36 rule 5): the band, the points and
 * curves move by `by`, and a wave's phase moves with them, so every copy stays where it was on the wall.
 */
export function shiftPattern(pattern: FacadePattern, by: number): FacadePattern {
  const driver = (d: FacadeDriver): FacadeDriver => {
    if (d.kind === 'point') return { ...d, x: d.x + by }
    if (d.kind === 'curve') return { ...d, points: d.points.map((p) => ({ x: p.x + by, z: p.z })) }
    if (d.kind === 'wave') return { ...d, phase: fraction(d.phase - (by * Math.cos((d.direction * Math.PI) / 180)) / d.length) }
    return d
  }
  const shifted: FacadePattern = { ...pattern, rules: pattern.rules.map((rule) => ({ ...rule, driver: driver(rule.driver) })) }
  if (pattern.band) shifted.band = { ...pattern.band, x0: pattern.band.x0 + by, x1: pattern.band.x1 + by }
  return shifted
}

/**
 * v38 (SPEC v38 rule 21): the pattern seen from the other end of its face: wrap metres X become `about` − X. The band,
 * the points and curves turn round `about`, a wave's direction and phase with them, so every rule's value stays where
 * it was on the face; noise and images do not turn (they may move), nor do the cells themselves.
 */
export function mirrorPattern(pattern: FacadePattern, about: number): FacadePattern {
  const driver = (d: FacadeDriver): FacadeDriver => {
    if (d.kind === 'point') return { ...d, x: about - d.x }
    if (d.kind === 'curve') return { ...d, points: d.points.map((p) => ({ x: about - p.x, z: p.z })) }
    if (d.kind === 'wave') {
      const cos = Math.cos((d.direction * Math.PI) / 180)
      return { ...d, direction: angle(180 - d.direction), phase: fraction(d.phase + (about * cos) / d.length) }
    }
    return d
  }
  const mirrored: FacadePattern = { ...pattern, rules: pattern.rules.map((rule) => ({ ...rule, driver: driver(rule.driver) })) }
  if (pattern.band) mirrored.band = { ...pattern.band, x0: about - pattern.band.x1, x1: about - pattern.band.x0 }
  return mirrored
}

/**
 * v38 (SPEC v38 rule 21): a wrapped face's pattern measured from its own start, as the face alone lays it out: its wrap
 * metres X are `at` + its own x, or on a face the wrap runs back along (`length` metres long) `at` + `length` − x.
 */
export const unwrappedPattern = (pattern: FacadePattern, wrap: { at: number; back: boolean }, length: number): FacadePattern =>
  wrap.back ? mirrorPattern(pattern, wrap.at + length) : shiftPattern(pattern, -wrap.at)

/**
 * A layer on the piece of its wall from `start` to `end` metres along it, measured from the piece's own start; none
 * when its band lies wholly off the piece. A layer of the four old kinds is the same on every piece. v38: a layer in a
 * wrap is the same on every piece too: its numbers are the wrap's metres, and the pieces stay in the wrap (rule 17).
 */
export function layerOnPiece(layer: Facade, start: number, end: number): Facade | undefined {
  if (!layer.pattern || layer.wrap) return layer
  const { band } = layer.pattern
  if (band && (band.x1 <= start + 1e-9 || band.x0 >= end - 1e-9)) return undefined
  return { ...layer, pattern: shiftPattern(layer.pattern, -start) }
}

/** Both sides' layers on a piece (see layerOnPiece); undefined when none is left. */
export function facadesOnPiece(facade: Partial<Record<Side, Facade>> | undefined, start: number, end: number): Partial<Record<Side, Facade>> | undefined {
  if (!facade) return undefined
  const kept: Partial<Record<Side, Facade>> = {}
  for (const side of ['left', 'right'] as const) {
    const layer = facade[side] && layerOnPiece(facade[side], start, end)
    if (layer) kept[side] = layer
  }
  return Object.keys(kept).length ? kept : undefined
}

/** A pattern as text for comparing, its numbers rounded to a micrometre (a wave's phase taken round its turn). */
function patternKey(pattern: FacadePattern): string {
  const round = (n: number) => Math.round(n * 1e6) / 1e6
  return JSON.stringify(pattern, (key, value: unknown) => {
    if (typeof value !== 'number') return value
    return key === 'phase' ? fraction(round(value)) : round(value)
  })
}

/**
 * Whether the second of two walls laid end to end, `length` metres along from the first's start, carries the first's
 * patterns (SPEC v36 rule 5): each side's pattern measured from the first's start is the first's own. Sides without
 * a pattern are compared as they are elsewhere (the heal key).
 */
export function samePatterns(first: Partial<Record<Side, Facade>> | undefined, second: Partial<Record<Side, Facade>> | undefined, length: number): boolean {
  return (['left', 'right'] as const).every((side) => {
    const p = first?.[side]?.pattern
    const q = second?.[side]?.pattern
    if (!p || !q) return !p && !q
    // v38: two faces of one wrap hold one pattern in the wrap's metres, nothing to carry on.
    const [u, v] = [first?.[side]?.wrap, second?.[side]?.wrap]
    if (u && v && u.id === v.id) return patternKey(p) === patternKey(q)
    return patternKey(p) === patternKey(shiftPattern(q, length))
  })
}
