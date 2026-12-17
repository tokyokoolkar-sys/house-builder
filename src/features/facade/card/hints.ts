// v36 (SPEC v36 rule 12): the card's soft hints. The face's compass direction from the site, a line for a shade preset
// on a poor face, and "Hard to build" for brick turned or pushed too far; v38 (SPEC v38 rule 3) for flat cells meeting
// on the inside of a curve. Never blocking. Pure.
import { Matrix4, Vector3 } from 'three'
import { FACADE_PATTERN } from '../../../core/constants'
import { facadeLimits } from '../../../core/openingShape'
import type { Facade, FacadePattern, Side, Site, Vec2, Wall } from '../../../core/types'
import { screenSegments, screenStretches } from '../../railings/screen/screenFace'
import { compassName } from '../../sitediagram/bearings'
import { FACE_RADIUS_MIN, faceLine, type FaceWall } from '../facadeGeometry'
import { arcLength, leftNormalAt } from '../../walls/arc'
import { partMatrix } from '../pattern/partGeometry'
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
/** v38: a wrap round an inside corner. */
export const CORNER_HINT = 'Hard to build: cells meet at an inside corner'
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

/** The corners of a unit part (every part's shape lies within them, scaled and turned by partMatrix). */
const CORNERS = [-0.5, 0.5].flatMap((x) => [-0.5, 0.5].flatMap((y) => [-0.5, 0.5].map((z) => new Vector3(x, y, z))))

/**
 * A cell's parts in plan, as drawn at their largest size: their box corners, x across from the copy's centre and z out
 * of its line (the copy stands `back` metres behind the line: 0 on a wall, half the cell's depth on a screen).
 */
function footprint(pattern: FacadePattern, back: number): Vec2[] {
  const size = largest(pattern)
  const [m, p] = [new Matrix4(), new Vector3()]
  return pattern.cell.parts.flatMap((part) => {
    partMatrix(part, m)
    return CORNERS.map((corner) => {
      p.copy(corner).applyMatrix4(m)
      return { x: p.x * size, z: p.z * size - back }
    })
  })
}

/**
 * v38 (SPEC v38 rule 3): whether flat copies of a pattern, standing on a line of radius `radius`, meet their neighbours
 * more than they do on a straight line. `corners` are the cell's parts in plan (footprint), `inward` metres of push
 * carry them toward the centre, and `toward` says which way of z that is. A copy's parts span the angles atan(x / r) of
 * their corners about the centre, r the radius each corner stands at; two neighbours, a pitch's angle apart, meet when
 * that span is wider. Their overlap in metres, at the deepest corner's radius, is measured against the straight line's
 * (parts wider than the pitch overlap there too, by design); more than MEET_MIN more is a meeting.
 */
export function meetOnCurve(pattern: FacadePattern, radius: number, corners: readonly Vec2[], inward: number, toward: 1 | -1 = 1): boolean {
  if (!corners.length) return false
  const pitch = Math.max(pattern.cell.w + pattern.jointX, 0.005)
  let [low, high, deepest, left, right] = [Infinity, -Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, z } of corners) {
    const depth = toward * z + inward
    const r = radius - depth
    if (r <= 0) return true
    const angle = Math.atan2(x, r)
    low = Math.min(low, angle)
    high = Math.max(high, angle)
    deepest = Math.max(deepest, depth)
    left = Math.min(left, x)
    right = Math.max(right, x)
  }
  const curved = (high - low - pitch / radius) * (radius - deepest)
  return curved > Math.max(0, right - left - pitch) + MEET_MIN
}

/**
 * v38: a curved wall side's line for meeting cells: only its concave face (the inside of the curve) can, and only one
 * that carries a pattern (FACE_RADIUS_MIN). Out of that face is toward the centre; the push out carries cells further.
 */
export function wallCurveHints(facade: Facade, wall: FaceWall, side: Side): string[] {
  const line = facade.pattern ? faceLine(wall, side, facadeLimits(facade).gap) : null
  if (!facade.pattern || !line || !line.concave || line.radius <= FACE_RADIUS_MIN) return []
  return meetOnCurve(facade.pattern, line.radius, footprint(facade.pattern, 0), pushOut(facade.pattern)) ? [CURVE_HINT] : []
}

/**
 * v38: a screen's line for meeting cells: the tightest bend inside any stretch. The drawing turns a node's `turn`
 * within half the shorter of its two segments either side (faceBend.ts), so neighbouring copies there turn as on a
 * radius of that segment's length over the turn. Its cells stand across the line, so either side may be the inside.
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
  const corners = footprint(pattern, pattern.cell.d / 2)
  const push = pushEither(pattern)
  return meetOnCurve(pattern, tightest, corners, push, 1) || meetOnCurve(pattern, tightest, corners, push, -1) ? [CURVE_HINT] : []
}

/** Every hint line for a side's layer, the compass line first: "Faces SW". */
export function facadeHints(facade: Facade, wall: FaceWall, side: Side, site: Site): { compass: string; lines: string[] } {
  const compass = faceCompass(wall, side, site)
  const shade = shadeHint(facade, compass, site.latitude)
  return { compass, lines: [...(shade ? [shade] : []), ...(facade.pattern ? buildHints(facade.pattern) : []), ...wallCurveHints(facade, wall, side)] }
}
