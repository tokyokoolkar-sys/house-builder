// Placing whole walls and healing the joints a removed wall leaves behind (SPEC v8 Q10, Q25).
import type { HouseDoc, Id, Opening, Side, Vec2, Wall } from '../../core/types'
import { followWall, onWallAt, reversedOnWall, shapesOn } from '../shapes/attach'
import { arcLength, arcOf, liesAlong, tangentAt } from './arc'
import { keepInRepeats, onLot, splitWall, splitWallsAlong, wallsMeeting } from './graph'
import { pointKey, samePoint } from './planar'
import { wallThickness } from '../../core/wallFaces'
import { samePatterns } from '../../core/facadePattern'
import { facadeLimits } from '../../core/openingShape'
import { faceLength } from '../facade/wrap/stretch'

export const ALREADY = 'A wall already stands here'
const BLOCKED = "Walls can't cross a door or window"
const OFF_LOT = 'Walls must stay on the lot'
const TALL_HERE = 'A tall wall already stands here'

const swapSides = <T>(record: Partial<Record<Side, T>>): Partial<Record<Side, T>> => {
  const swapped: Partial<Record<Side, T>> = {}
  if (record.left !== undefined) swapped.right = record.left
  if (record.right !== undefined) swapped.left = record.right
  return swapped
}

/**
 * The same wall drawn the other way: each physical face keeps its finish and band, and each opening
 * stays where it is (offset from the other end; flip toggled, which keeps the leaves on the same face
 * and the handle at the same physical edge).
 */
export function reversedWall(wall: Wall, openings: readonly Opening[]): { wall: Wall; openings: Opening[] } {
  const length = arcLength(wall)
  const reversed: Wall = {
    ...wall,
    a: wall.b,
    b: wall.a,
    bulge: -wall.bulge,
    finish: { left: wall.finish.right, right: wall.finish.left },
  }
  if (wall.band) reversed.band = swapSides(wall.band)
  // v16: a facade layer stays on its physical face, as the finish does. v38: a face in a wrap now runs the other way
  // along its wall; its `at` stays, measured at the same node (SPEC v38 rule 12).
  if (wall.facade) {
    reversed.facade = swapSides(wall.facade)
    for (const side of ['left', 'right'] as const) {
      const layer = reversed.facade[side]
      if (layer?.wrap) reversed.facade[side] = { ...layer, wrap: { ...layer.wrap, back: !layer.wrap.back } }
    }
  }
  // v12: the body stays where it is, and so does each frame's face: left and right swap with the direction.
  if (wall.offset) reversed.offset = -wall.offset
  const otherSide = (o: Opening): Opening =>
    o.depth === 'left' ? { ...o, depth: 'right' } : o.depth === 'right' ? { ...o, depth: 'left' } : o
  return { wall: reversed, openings: openings.map((o) => otherSide({ ...o, offset: length - o.offset, flip: !o.flip })) }
}

/**
 * Puts a whole wall (every field kept, its openings and attached shapes already in `next`) into `next`, a working
 * copy, as drawing it there would: it splits the walls it meets and is split where they meet it, its
 * openings and shapes following onto the pieces. Refused where it shares a stretch with another wall (any level),
 * leaves the lot, or a split would fall inside an opening. Gives the ids of its pieces, a to b.
 */
export function placeWall(next: HouseDoc, wall: Wall): Id[] | { error: string } {
  if (!onLot(next, wall)) return { error: OFF_LOT }
  const met = wallsMeeting(next, wall)
  if (liesAlong(wall, met.filter((other) => other.levelId !== wall.levelId))) return { error: TALL_HERE }
  if (liesAlong(wall, met)) return { error: ALREADY }
  const splits = splitWallsAlong(next, wall, met)
  if (!splits) return { error: BLOCKED }
  next.walls[wall.id] = wall
  const pieces = splitWall(next, wall, splits)
  return pieces ?? { error: BLOCKED }
}

// v12: walls of another thickness, or off their lines differently, stay two walls; v13: so do walls of two bottoms;
// v16: and walls with other facade layers; v17: and walls of two low tops, or one up to the roof and one not.
// v36: a pattern is compared once the two are laid end to end (samePatterns), measured from the first one's start.
// v42 (SPEC v42 P4): and walls of two paints on their ends or tops.
const healKey = (w: Wall) =>
  JSON.stringify([w.finish, w.band ?? null, w.height ?? null, w.heightTo ?? null, wallThickness(w), w.offset ?? 0, w.base ?? 0, layersApartFromPatterns(w.facade), w.low ?? null, w.toRoof ?? false, w.ends ?? null, w.top ?? null])
/** Each side's layer without its pattern's numbers, which move with where the wall starts. */
// v38: and a wrap by its id alone (each face's `at` and `back` are its own).
const layersApartFromPatterns = (facade: Wall['facade']) =>
  facade ? Object.fromEntries(Object.entries(facade).map(([side, layer]) => [side, { ...layer, pattern: layer.pattern ? true : undefined, wrap: layer.wrap?.id }])) : null
const sameFields = (p: Wall, q: Wall) => healKey(p) === healKey(q)

/** Whether two walls meeting end to end at a point continue one line or one circle. */
function continues(first: Wall, second: Wall): boolean {
  const [p, q] = [arcOf(first), arcOf(second)]
  if (!p !== !q) return false
  if (p && q) {
    const close = (x: number, y: number) => Math.abs(x - y) < 1e-6 * Math.max(1, p.radius)
    if (!close(p.radius, q.radius) || !close(p.center.x, q.center.x) || !close(p.center.z, q.center.z)) return false
    // The same sense round the circle, and together no more than a half circle, a wall's limit: a longer arc
    // would bow out further than half its chord.
    return Math.sign(p.sweep) === Math.sign(q.sweep) && Math.abs(p.sweep + q.sweep) <= Math.PI + 1e-9
  }
  const t = tangentAt(first, arcLength(first))
  const u = tangentAt(second, 0)
  return Math.abs(t.x * u.z - t.z * u.x) < 1e-9 && t.x * u.x + t.z * u.z > 0
}

/** The bulge of the arc that runs over both arcs, end to end. */
function joinedBulge(first: Wall, second: Wall): number {
  const p = arcOf(first)
  const q = arcOf(second)
  if (!p || !q) return 0
  const sweep = p.sweep + q.sweep
  return Math.sign(sweep) * p.radius * (1 - Math.cos(sweep / 2))
}

/**
 * Joins the two walls that now meet alone at each of `points` (where removed walls used to end),
 * when they continue one line or circle with the same finishes, bands and height. A point where any
 * other wall of any level still ends is left alone, as are walls drawn end to end elsewhere (v5).
 * Their openings and attached shapes go onto the joined wall. Changes `next` in place.
 */
export function healJoints(next: HouseDoc, points: readonly Vec2[]): void {
  const seen = new Set<string>()
  for (const point of points) {
    const key = pointKey(point)
    if (seen.has(key)) continue
    seen.add(key)
    const ending = Object.values(next.walls).filter((w) => samePoint(w.a, point) || samePoint(w.b, point))
    if (ending.length !== 2) continue
    let [first, second] = ending
    if (first.levelId !== second.levelId || !sameFields(first, second)) continue
    const openingsOf = (id: Id) => Object.values(next.openings).filter((o) => o.wallId === id)
    let firstOpenings = openingsOf(first.id)
    let secondOpenings = openingsOf(second.id)
    let firstShapes = shapesOn(next, first.id)
    let secondShapes = shapesOn(next, second.id)
    // Orient them a→point→b.
    if (samePoint(first.a, point)) {
      firstShapes = firstShapes.map((shape) => reversedOnWall(shape, arcLength(first)))
      ;({ wall: first, openings: firstOpenings } = reversedWall(first, firstOpenings))
    }
    if (samePoint(second.b, point)) {
      secondShapes = secondShapes.map((shape) => reversedOnWall(shape, arcLength(second)))
      ;({ wall: second, openings: secondOpenings } = reversedWall(second, secondOpenings))
    }
    if (!continues(first, second)) continue
    const length = arcLength(first)
    // v36 (SPEC v36 rule 5): the joined wall keeps the first one's layers, as it keeps its finish, so the second's
    // pattern must be the first's carried on past the joint.
    if (!samePatterns(first.facade, second.facade, length)) continue
    const joined: Wall = { ...first, b: second.b, bulge: joinedBulge(first, second) }
    // v38 (SPEC v38 rule 12): a face a wrap runs back along has its `at` beside the wall's end node, which is now the
    // second wall's: its `at` there (the first's less the second's face where they are not one wrap).
    for (const side of ['left', 'right'] as const) {
      const layer = joined.facade?.[side]
      if (!layer?.wrap?.back) continue
      const other = second.facade?.[side]?.wrap
      const at = other?.id === layer.wrap.id ? other.at : layer.wrap.at - faceLength(second, side, facadeLimits(layer).gap)
      joined.facade = { ...joined.facade, [side]: { ...layer, wrap: { ...layer.wrap, at } } }
    }
    delete next.walls[second.id]
    next.walls[first.id] = joined
    // A repeat that held the joined-in wall keeps the whole wall now (SPEC v13 rule 15).
    keepInRepeats(next, second.id, [first.id])
    for (const o of firstOpenings) next.openings[o.id] = o
    for (const o of secondOpenings) next.openings[o.id] = { ...o, wallId: first.id, offset: o.offset + length }
    for (const shape of firstShapes) next.shapes[shape.id] = followWall(next, shape)
    for (const shape of secondShapes) next.shapes[shape.id] = followWall(next, onWallAt(shape, first.id, shape.attach.offset + length))
  }
}
