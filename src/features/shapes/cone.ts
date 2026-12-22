// A prism on a cone roof (SPEC v50 rule 17): its outline wraps round the cone as a sheet of paper does, which a cone takes
// without stretching, so lengths, areas and circles stay as they were drawn. The sheet touches the cone along one line up to
// the tip; a point of it keeps its distance from the tip, and turns about the cone's upright by its own angle there over the
// cosine of the slope. The prism runs plumb: a cone roof is solid down to its level underside. Pure.
import { Vector2 } from 'three'
import type { Vec2 } from '../../core/types'
import type { Point3 } from '../../scene/arrowMath'
import { TIGHTEST } from './bend'
import { outlineInStrips } from './strips'

/** A cone roof as drawn, in the house. */
export interface Cone {
  centre: Vec2
  /** its tip's height, and its underside's */
  tip: number
  base: number
  /** its eave's radius */
  radius: number
}

/** A sheet against a cone, in its own x and y, its z out of the cone where it touches. */
export interface Sheet {
  /** the cone's tip, on the sheet */
  tip: Vec2
  /** unit, the way up to the tip where it touches */
  up: Vec2
  /** of the cone's slope */
  cos: number
  sin: number
}

/** A point of the cone: how far it is turned from the line the sheet touches along, radians, and how far from the tip, metres. */
export interface OnCone {
  turn: number
  far: number
}

/** no nearer the tip than this, metres down the slope: tighter than anything is wrapped */
export const tipClear = (cos: number): number => TIGHTEST / cos
/** an outline goes no further round than this share of the whole cone */
const ROUND = 0.97
/** on the sheet it is drawn on, no further to either side than this from the line it touches along, radians */
const WIDEST = (80 * Math.PI) / 180
/** the most a drawn piece turns, and the most it is off the cone, as smooth as the roof is drawn (walls/arc) */
const PIECE_TURN = (3 * Math.PI) / 180
const PIECE_OFF = 2e-4

export const slopeOf = ({ tip, base, radius }: Cone): { cos: number; sin: number; tan: number; far: number } => {
  const far = Math.hypot(radius, tip - base)
  return { cos: radius / far, sin: (tip - base) / far, tan: (tip - base) / radius, far }
}

/** The cone's height over a point of the plan. */
export const coneTopAt = (cone: Cone, p: Vec2): number => cone.tip - slopeOf(cone).tan * Math.hypot(p.x - cone.centre.x, p.z - cone.centre.z)

/** How far each way round, on the sheet, an outline may be drawn from the line it touches along. */
export const widestTurn = (cos: number): number => Math.min(WIDEST, Math.PI * cos * ROUND)

const rightOf = ({ up }: Sheet): Vec2 => ({ x: up.z, z: -up.x })

/** Where on the cone a point of the sheet comes. */
export function rolled(sheet: Sheet, p: Vec2): OnCone {
  const right = rightOf(sheet)
  const [x, z] = [p.x - sheet.tip.x, p.z - sheet.tip.z]
  return { turn: Math.atan2(x * right.x + z * right.z, -(x * sheet.up.x + z * sheet.up.z)) / sheet.cos, far: Math.hypot(x, z) }
}

/** The point of the sheet that comes there. */
export function unrolled(sheet: Sheet, { turn, far }: OnCone): Vec2 {
  const right = rightOf(sheet)
  const [across, down] = [far * Math.sin(turn * sheet.cos), far * Math.cos(turn * sheet.cos)]
  return { x: sheet.tip.x + right.x * across - sheet.up.x * down, z: sheet.tip.z + right.z * across - sheet.up.z * down }
}

/** Straight up, in the sheet's own axes. */
const upright = ({ up, cos, sin }: Sheet): Point3 => ({ x: up.x * sin, y: up.z * sin, z: cos })
/** Level and away from the cone's middle, `turn` round it. */
function outward(sheet: Sheet, turn: number): Point3 {
  const { up, cos, sin } = sheet
  const right = rightOf(sheet)
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  return { x: -up.x * cos * c + right.x * s, y: -up.z * cos * c + right.z * s, z: sin * c }
}

/** A point of the cone in the sheet's own axes, `rise` metres straight up from it. */
export function conePoint(sheet: Sheet, { turn, far }: OnCone, rise = 0): Point3 {
  const [out, up] = [outward(sheet, turn), upright(sheet)]
  const [across, along] = [far * sheet.cos, rise - far * sheet.sin]
  return { x: sheet.tip.x + out.x * across + up.x * along, y: sheet.tip.z + out.y * across + up.y * along, z: out.z * across + up.z * along }
}

/** The way out of the cone there, unit, in the sheet's own axes. */
export function coneOut(sheet: Sheet, turn: number): Point3 {
  const [out, up] = [outward(sheet, turn), upright(sheet)]
  return { x: out.x * sheet.sin + up.x * sheet.cos, y: out.y * sheet.sin + up.y * sheet.cos, z: out.z * sheet.sin + up.z * sheet.cos }
}

/** Where on the cone a point in the sheet's own axes is, straight over or under it. */
export function onConeAt(sheet: Sheet, p: Point3): OnCone {
  const from = { x: p.x - sheet.tip.x, y: p.y - sheet.tip.z, z: p.z }
  const along = (way: Point3) => from.x * way.x + from.y * way.y + from.z * way.z
  const right = rightOf(sheet)
  const [ahead, aside] = [along(outward(sheet, 0)), along({ x: right.x, y: right.z, z: 0 })]
  return { turn: Math.atan2(aside, ahead), far: Math.hypot(ahead, aside) / sheet.cos }
}

/** How far round a piece may go, this far from the tip. */
const pieceTurn = (sheet: Sheet, far: number): number => Math.min(PIECE_TURN, Math.sqrt((8 * PIECE_OFF) / Math.max(TIGHTEST, far * sheet.cos)))

/** halvings of one line at most: past any that is not round the tip */
const HALVINGS = 10

/** The points between two of the sheet that a line there needs to lie on the cone: halved until each piece is as near as PIECE_OFF. */
function pointsBetween(sheet: Sheet, p: Vec2, q: Vec2, halvings = HALVINGS): Vec2[] {
  const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }
  const [a, b, m] = [p, q, mid].map((one) => rolled(sheet, one))
  const [turn, round] = [Math.abs(b.turn - a.turn), Math.max(a.far, b.far) * sheet.cos]
  // A piece is straight across the curve, and even between its ends in turn and in distance from the tip, which the line is not.
  const off = (round * turn * turn) / 8 + Math.hypot((m.turn - (a.turn + b.turn) / 2) * round, m.far - (a.far + b.far) / 2)
  if (halvings === 0 || (turn <= PIECE_TURN && off <= PIECE_OFF)) return []
  return [...pointsBetween(sheet, p, mid, halvings - 1), mid, ...pointsBetween(sheet, mid, q, halvings - 1)]
}

/** A line on the sheet through these points, with as many more between them as the cone asks; round to the first when closed. */
export const sheetPath = (sheet: Sheet, points: readonly Vec2[], closed: boolean): Vec2[] =>
  points.flatMap((p, i) => [p, ...(i + 1 < points.length || closed ? pointsBetween(sheet, p, points[(i + 1) % points.length]) : [])])

export interface ConeStrips {
  points: OnCone[]
  /** counter-clockwise seen from outside */
  triangles: [number, number, number][]
  /** the edge, then each hole's, as points in order; the edge counter-clockwise, the holes the other way */
  loops: number[][]
}

/** An outline of the sheet, less its holes, in strips that run up to the tip: the only straight lines on a cone. */
export function coneStrips(sheet: Sheet, outline: readonly Vec2[], holes: readonly (readonly Vec2[])[] = []): ConeStrips {
  const rings = [outline, ...holes].map((ring) => sheetPath(sheet, ring, true).map((p) => rolled(sheet, p)))
  const fars = rings[0].map(({ far }) => far)
  // Laid out as metres round it at its middle, and down from the tip.
  const round = ((Math.min(...fars) + Math.max(...fars)) / 2) * sheet.cos
  const [edge, ...inner] = rings.map((ring) => ring.map(({ turn, far }) => new Vector2(turn * round, -far)))
  const { points, triangles, loops } = outlineInStrips(edge, pieceTurn(sheet, Math.max(...fars)) * round, inner)
  return { points: points.map(({ x, y }) => ({ turn: x / round, far: -y })), triangles, loops }
}

/** Whether an outline of the sheet goes round the cone less than once. */
export function roundOnce(sheet: Sheet, outline: readonly Vec2[]): boolean {
  const turns = outline.map((p) => rolled(sheet, p).turn)
  return Math.max(...turns) - Math.min(...turns) < 2 * Math.PI * ROUND
}

/** The rectangle on the sheet from its corner `p` towards `q`, its sides whole steps: its middle line runs up to the tip. */
export function rectangleTo(tip: Vec2, p: Vec2, q: Vec2, step: number): Vec2[] | null {
  const middle = { x: (p.x + q.x) / 2 - tip.x, z: (p.z + q.z) / 2 - tip.z }
  const off = Math.hypot(middle.x, middle.z)
  if (off === 0) return null
  const lean = { x: -middle.x / off, z: -middle.z / off }
  const whole = (metres: number) => Math.round(metres / step) * step
  const [w, h] = [whole((q.x - p.x) * lean.z - (q.z - p.z) * lean.x), whole((q.x - p.x) * lean.x + (q.z - p.z) * lean.z)]
  // The way up the middle line, for which the corner is half the width to the side of it.
  const from = { x: p.x - tip.x, z: p.z - tip.z }
  const far2 = from.x * from.x + from.z * from.z
  if (w === 0 || h === 0 || far2 <= (w * w) / 4) return null
  const down = Math.sqrt(far2 - (w * w) / 4)
  const up = { x: ((w / 2) * from.z - down * from.x) / far2, z: -((w / 2) * from.x + down * from.z) / far2 }
  const at = (x: number, z: number): Vec2 => ({ x: p.x + up.z * x + up.x * z, z: p.z - up.x * x + up.z * z })
  return [p, at(w, 0), at(w, h), at(0, h)]
}

/** How far along a ray it meets the cone from outside, over its tip's height left out; null when it does not. */
export function coneDistance(cone: Cone, origin: Point3, way: Point3): number | null {
  const tan2 = slopeOf(cone).tan ** 2
  const [x, y, z] = [origin.x - cone.centre.x, origin.y - cone.tip, origin.z - cone.centre.z]
  const [a, b, c] = [tan2 * (way.x ** 2 + way.z ** 2) - way.y ** 2, tan2 * (x * way.x + z * way.z) - y * way.y, tan2 * (x * x + z * z) - y * y]
  const root = b * b - a * c
  if (root < 0) return null
  const found = Math.abs(a) < 1e-12 ? (b === 0 ? [] : [-c / (2 * b)]) : [(-b - Math.sqrt(root)) / a, (-b + Math.sqrt(root)) / a]
  const seen = found.filter((t) => {
    // Under the tip (the sum has a second cone over it), and going in.
    const [px, py, pz] = [x + way.x * t, y + way.y * t, z + way.z * t]
    return t > 0 && py < 0 && tan2 * (px * way.x + pz * way.z) - py * way.y < 0
  })
  return seen.length ? Math.min(...seen) : null
}
