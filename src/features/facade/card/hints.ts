// v36 (SPEC v36 rule 12): the card's soft hints. The face's compass direction from the site, a line for a shade preset
// on a poor face, and "Hard to build" for brick turned or pushed too far; v38 (SPEC v38 rule 3) for flat cells meeting
// on the inside of a curve. Never blocking. Pure.
import { FACADE_PATTERN } from '../../../core/constants'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, FacadePattern, Side, Site, Vec2, Wall } from '../../../core/types'
import { screenSegments, screenStretches } from '../../railings/screen/screenFace'
import { compassName } from '../../sitediagram/bearings'
import { FACE_RADIUS_MIN, faceLine, type FaceWall } from '../facadeGeometry'
import { arcLength, leftNormalAt } from '../../walls/arc'
import { isShadePreset } from './presets'

/** Brick turned further than this either way is hard to lay, degrees. */
export const BRICK_TURN_MAX = 20
/** A shade member counts as laid one way when it is this many times longer that way than the other. */
const LONG = 3

/**
 * The compass bearing a wall side faces (its outward normal at the wall's middle), degrees from true north toward east,
 * [0, 360). The site's north is the bearing of true north clockwise from plan -z, so a plan bearing less north is true.
 */
export function faceBearing(wall: Pick<Wall, 'a' | 'b' | 'bulge'>, side: Side, north: number): number {
  const left = leftNormalAt(wall, arcLength(wall) / 2)
  const out = side === 'left' ? left : { x: -left.x, z: -left.z }
  // Clockwise from plan -z: (sin θ, -cos θ).
  const plan = (Math.atan2(out.x, -out.z) * 180) / Math.PI
  const bearing = (((plan - north) % 360) + 360) % 360
  return Math.abs(bearing - 360) < 1e-9 ? 0 : bearing
}

/** The face's point of the compass, of eight: "N", "NE", … */
export const faceCompass = (wall: Pick<Wall, 'a' | 'b' | 'bulge'>, side: Side, site: Site): string => compassName(faceBearing(wall, side, site.north), 8)

/** The way a shade layer's members run: vertical (fins, slats, louvres ↕), horizontal (rods, louvres ↔), or neither. */
export function shadeLie(facade: Facade): 'vertical' | 'horizontal' | null {
  if (facade.kind === 'louvreV') return 'vertical'
  if (facade.kind === 'louvreH') return 'horizontal'
  if (facade.kind !== 'pattern' || !facade.pattern || !isShadePreset(facade)) return null
  const parts = facade.pattern.cell.parts
  if (!parts.length) return null
  const across = Math.max(...parts.map((p) => p.sx))
  const up = Math.max(...parts.map((p) => p.sy))
  return up >= across * LONG ? 'vertical' : across >= up * LONG ? 'horizontal' : null
}

/** The sun side's point: south in the northern hemisphere, north in the southern; none on the equator. */
export const sunSide = (latitude: number): 'S' | 'N' | null => (latitude > 0 ? 'S' : latitude < 0 ? 'N' : null)

/** One line for a shade layer on a poor face, or null (rule 12). */
export function shadeHint(facade: Facade, compass: string, latitude: number): string | null {
  const lie = shadeLie(facade)
  if (lie === 'horizontal' && (compass === 'E' || compass === 'W')) return `${compass === 'E' ? 'East' : 'West'} face: vertical fins suit`
  if (lie === 'vertical' && compass === sunSide(latitude)) return 'Sun side: horizontal shading suits'
  return null
}

/** The most a property's rules can add up to, either way (rules on one property add). */
const reach = (pattern: FacadePattern, property: 'turn' | 'push' | 'size', pick: (min: number, max: number) => number) =>
  pattern.rules.filter((rule) => rule.property === property).reduce((sum, rule) => sum + pick(rule.min, rule.max), 0)

/** "Hard to build" lines for a pattern with a brick part (rule 12): turned past ±20°, or pushed past half the cell's depth. */
export function buildHints(pattern: FacadePattern): string[] {
  if (!pattern.cell.parts.some((part) => part.material.kind === 'brick')) return []
  const out: string[] = []
  const turn = reach(pattern, 'turn', (min, max) => Math.max(Math.abs(min), Math.abs(max)))
  if (turn > BRICK_TURN_MAX + 1e-9) out.push(`Hard to build: brick turned past ${BRICK_TURN_MAX}°`)
  const push = reach(pattern, 'push', (min, max) => Math.max(min, max))
  if (push > pattern.cell.d / 2 + 1e-9) out.push('Hard to build: brick pushed out past half the cell depth')
  return out
}

/** v38 (SPEC v38 rule 3): the line for flat cells meeting on the inside of a curve. */
export const CURVE_HINT = 'Hard to build: cells meet on the inside of the curve'
/** Fronts overlapping by less than this, metres, are taken as touching, not meeting. */
const MEET_MIN = 0.001

/** A rule sum held within its property's limits, as applyRules holds it (rules.ts). */
const held = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, value))

/** The largest a copy is drawn: size rules add their change from 1 (rules.ts), held within the size limits. */
const largest = (pattern: FacadePattern) =>
  held(1 + reach(pattern, 'size', (min, max) => Math.max(min, max) - 1), FACADE_PATTERN.rule.size)

/** The most the push rules carry a copy out of its face (0 when none push out), held within the push limits. */
const pushOut = (pattern: FacadePattern) => Math.max(0, held(reach(pattern, 'push', (min, max) => Math.max(min, max)), FACADE_PATTERN.rule.push))

/** The most the push rules carry a copy either way from its line. */
const pushEither = (pattern: FacadePattern) =>
  Math.max(pushOut(pattern), -held(reach(pattern, 'push', (min, max) => Math.min(min, max)), FACADE_PATTERN.rule.push))

/**
 * v38 (SPEC v38 rule 3): whether flat copies standing on a line of radius `radius`, reaching `reach` metres from it
 * toward its centre, meet their neighbours there: their front corners (half the cell's width out, at its largest size)
 * pass each other when the cell's angle there is wider than the angle of a pitch along the line.
 */
export function meetOnCurve(pattern: FacadePattern, radius: number, reach: number): boolean {
  const pitch = Math.max(pattern.cell.w + pattern.jointX, 0.005)
  const inner = radius - reach
  if (inner <= 0) return true
  return inner * (2 * Math.atan((pattern.cell.w * largest(pattern)) / 2 / inner) - pitch / radius) > MEET_MIN
}

/**
 * v38: a curved wall side's line for meeting cells: only its concave face (the inside of the curve) can, and only one
 * that carries a pattern (FACE_RADIUS_MIN). The cells reach their depth at their largest size, plus their push out.
 */
export function wallCurveHints(facade: Facade, wall: FaceWall, side: Side): string[] {
  const line = facade.pattern ? faceLine(wall, side, facadeLimits(facade).gap) : null
  if (!facade.pattern || !line || !line.concave || line.radius <= FACE_RADIUS_MIN) return []
  const reach = facade.pattern.cell.d * largest(facade.pattern) + pushOut(facade.pattern)
  return meetOnCurve(facade.pattern, line.radius, reach) ? [CURVE_HINT] : []
}

/**
 * v38: a screen's line for meeting cells: the tightest bend inside any stretch. The drawing turns a node's `turn`
 * within half the shorter of its two segments either side (faceBend.ts), so neighbouring copies there turn as on a
 * radius of that segment's length over the turn. The cells reach half their depth at their largest size, plus their
 * largest push either way from the line.
 */
export function screenCurveHints(pattern: FacadePattern, nodes: readonly Vec2[]): string[] {
  let tightest = Infinity
  for (const { segments } of screenStretches(screenSegments(nodes))) {
    for (let i = 1; i < segments.length; i++) {
      const [p, q] = [segments[i - 1], segments[i]]
      const turn = Math.acos(Math.min(1, Math.max(-1, p.ux * q.ux + p.uz * q.uz)))
      if (turn > 1e-6) tightest = Math.min(tightest, Math.min(p.s1 - p.s0, q.s1 - q.s0) / turn)
    }
  }
  if (!Number.isFinite(tightest)) return []
  return meetOnCurve(pattern, tightest, (pattern.cell.d / 2) * largest(pattern) + pushEither(pattern)) ? [CURVE_HINT] : []
}

/** Every hint line for a side's layer, the compass line first: "Faces SW". */
export function facadeHints(facade: Facade, wall: FaceWall, side: Side, site: Site): { compass: string; lines: string[] } {
  const compass = faceCompass(wall, side, site)
  const shade = shadeHint(facade, compass, site.latitude)
  return { compass, lines: [...(shade ? [shade] : []), ...(facade.pattern ? buildHints(facade.pattern) : []), ...wallCurveHints(facade, wall, side)] }
}
