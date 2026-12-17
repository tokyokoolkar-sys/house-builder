// v16: an opening's outline and the springing of an arch (SPEC v16 rules 1, 2, 6). All pure: the outline is the
// hole's shape in the opening's own frame, x along the wall from its centre and z up from its sill, counter-clockwise.
import { ARCH_RISE_MIN, DEFAULT_GLASS, FACADE } from './constants'
import { defaultPattern, patternLimits } from './facadePattern'
import type { Facade, Opening, OpeningShape, OpeningSpec, Vec2 } from './types'

/** Curves are sampled at least this often per half circle (SPEC v16 rule 6). */
const PER_HALF_CIRCLE = 16

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** An opening's shape; absent is a rectangle, as before v16. */
export function openingShape(spec: OpeningSpec): OpeningShape {
  return spec.shape ?? 'rect'
}

/**
 * An arch's rise in metres: its head's height over the springing line. Absent is a semicircle (width / 2); always
 * ARCH_RISE_MIN up to the smaller of that and the height. Zero for the other shapes.
 */
export function archRise(spec: OpeningSpec): number {
  if (openingShape(spec) !== 'arch') return 0
  const top = Math.min(spec.width / 2, spec.height)
  return clamp(spec.rise ?? spec.width / 2, Math.min(ARCH_RISE_MIN, top), top)
}

/** Metres above the sill where an arch's jambs end: the rise is taken off the top. A round opening springs at its middle. */
export function springing(spec: OpeningSpec): number {
  switch (openingShape(spec)) {
    case 'arch':
      return spec.height - archRise(spec)
    case 'round':
      return spec.height / 2
    default:
      return spec.height
  }
}

/**
 * v25 (SPEC V5): glass that does not slide. Fixed glass is fixed; glass with no glazing set is fixed only when it is
 * block glass, since blocks never slide. Anything that is not glass is never fixed glass.
 */
export function glassFixed(opening: Pick<Opening, 'fill' | 'glazing' | 'glass'>): boolean {
  if (opening.fill !== 'glass') return false
  if (opening.glazing !== undefined) return opening.glazing === 'fixed'
  return (opening.glass ?? DEFAULT_GLASS).pattern === 'blocks'
}

const point = (x: number, z: number): Vec2 => ({ x, z })

/**
 * Points on a circle from angle `from` through `sweep` radians (inclusive of both ends), at least 16 per half circle
 * and at most `maxStep` metres apart along the arc.
 */
function arcPoints(centre: Vec2, radius: number, from: number, sweep: number, maxStep: number): Vec2[] {
  const steps = Math.max(1, Math.ceil(Math.max((PER_HALF_CIRCLE * Math.abs(sweep)) / Math.PI, (radius * Math.abs(sweep)) / maxStep)))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + (sweep * i) / steps
    return point(centre.x + radius * Math.cos(angle), centre.z + radius * Math.sin(angle))
  })
}

/** The hole's outline, counter-clockwise, in the opening's own frame (see the file's note). */
export function shapeOutline(spec: OpeningSpec, maxStep = 0.05): Vec2[] {
  const { width, height } = spec
  const half = width / 2
  switch (openingShape(spec)) {
    case 'arch': {
      // The head is a circular segment through the two top corners of the jambs, its top at the rise.
      const rise = archRise(spec)
      const springLine = springing(spec)
      const radius = (half * half + rise * rise) / (2 * rise)
      const centre = point(0, springLine + rise - radius)
      const right = Math.atan2(springLine - centre.z, half)
      const left = Math.PI - right
      const head = arcPoints(centre, radius, right, left - right, maxStep)
      return dropRepeats([point(-half, 0), point(half, 0), ...head])
    }
    case 'round': {
      // A circle of the opening's width, from its bottom point round counter-clockwise (the last point is the first).
      const ring = arcPoints(point(0, half), half, -Math.PI / 2, 2 * Math.PI, maxStep)
      ring.pop()
      return ring
    }
    default:
      return [point(-half, 0), point(half, 0), point(half, height), point(-half, height)]
  }
}

/**
 * Drops a point that is the same as the one before it, and a last one that is the first again (an arch with no jambs
 * starts and ends where its head does).
 */
function dropRepeats(points: Vec2[]): Vec2[] {
  const same = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z) <= 1e-9
  const kept = points.filter((p, i) => i === 0 || !same(p, points[i - 1]))
  if (kept.length > 1 && same(kept[kept.length - 1], kept[0])) kept.pop()
  return kept
}

/**
 * A facade layer with each number pulled into its limits (SPEC v16 rule 12): the spacing never less than the
 * size plus its over-size, and "over openings" kept only for louvres.
 */
export function facadeLimits(f: Facade): Facade {
  const size = clamp(f.size, FACADE.size.min, FACADE.size.max)
  const kept: Facade = {
    ...f,
    gap: clamp(f.gap, FACADE.gap.min, FACADE.gap.max),
    depth: clamp(f.depth, FACADE.depth.min, FACADE.depth.max),
    size,
    spacing: clamp(f.spacing, size + FACADE.spacing.overSize, FACADE.spacing.max),
  }
  const louvre = f.kind === 'louvreV' || f.kind === 'louvreH'
  if (!louvre || f.overOpenings !== true) delete kept.overOpenings
  // v36: a pattern's own numbers too; only a pattern layer has one.
  if (f.kind === 'pattern') kept.pattern = patternLimits(f.pattern ?? defaultPattern())
  else delete kept.pattern
  // v38: only a pattern layer can be one face of a wrap.
  if (f.kind !== 'pattern') delete kept.wrap
  return kept
}
