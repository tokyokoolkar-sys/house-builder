// v43 (SPEC v43 J3): where the walls standing on an upper level's floor meet that level's slabs. A slab's side gives way
// above the floor to the walls' faces there, and a wall's rest (the slab-thick piece it stands on) to the slab under it.
import { byList } from '../../core/byList'
import { byLists } from '../../core/byLists'
import { byText } from '../../core/byText'
import { SLAB_THICKNESS } from '../../core/constants'
import polygonClipping, { type Polygon } from 'polygon-clipping'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { bottomOf, levelBase, levelIndex, levelTop } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { FloorFinish, HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { restOf } from '../../core/untouched'
import { houseView } from '../../core/view'
import { roomLook } from '../finishes/roomFinishes'
import { openCornerEnds } from '../openings/corner'
import { holesOf, throughPieces } from '../openings/runs'
import { bodyAlong, tallWindowPieces } from '../openings/throughWindows'
import { arcLength } from '../walls/arc'
import { clearOf, clearPrisms } from '../walls/clearance'
import { solidOutlines } from '../railings/railingBody'
import { drawnStyle, FLAT_THICKNESS } from '../roofs/roofGeometry'
import { flatRoofOutline } from '../roofs/surface'
import { wallPrisms, type OpenEnd, type Prism } from '../walls/footprint'
import { wallBands, type Band } from '../walls/joins'
import { roomsFor } from '../walls/useRooms'
import { drawnOf, levelSlabOutlines } from './fit'
import { stairHoles, voidHoles } from './slab'

/** how far a wall's face may lie off a slab's side and still be in it */
export const BESIDE_TOUCH = 0.001
/** how high above the floor the walls are read for a slab: past the highest top its side reaches there (a patch's) */
const STRIP = 0.05

interface Standing {
  wall: Wall
  band: Band
}

/** v57: the lists read for the walls on a level, what they stand on and what they leave of it, besides the roofs (bodiesRest). */
export const BODY_LISTS = ['levels', 'walls', 'openings', 'floors', 'voids', 'rooms', 'repeats'] as const

const bodyRests = new WeakMap<HouseDoc, { house: object; rest: object }>()

/**
 * v57 (letting go in time): what stands for a house where its walls' bodies and rests are kept: one object while those lists say the
 * same, so that a tree, a column or the pitch of a roof has none of it worked out again. Of the roofs only the outlines of the flat
 * ones that lie in a floor are read (terraces), unless a wall goes up to one: then nothing but the stairs and railings is left out.
 */
export function bodiesRest(view: HouseDoc): object {
  const house = restOf(view)
  const last = bodyRests.get(view)
  if (last?.house === house) return last.rest
  const rest = Object.values(view.walls).some((wall) => wall.toRoof) ? house : byLists(view, BODY_LISTS, JSON.stringify(view.levels.map(({ id }) => terraces(view, id))))
  bodyRests.set(view, { house, rest })
  return rest
}

/** v55: these and all that is kept by bodiesRest here outlive a change of a stair or a railing: nothing of either is read for them. */
const standingOf = new WeakMap<object, Map<Id, Standing[]>>()

/** The walls of a level standing on its floor (not on a platform), each with its lowest band. */
export function standing(view: HouseDoc, levelId: Id): Standing[] {
  const rest = bodiesRest(view)
  let levels = standingOf.get(rest)
  if (!levels) standingOf.set(rest, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) {
    const bands = levelIndex(view, levelId) < 0 ? new Map<Id, Band[]>() : wallBands(view, levelId)
    found = Object.values(view.walls).flatMap((wall) => {
      const band = wall.levelId === levelId && bottomOf(wall) === 0 ? bands.get(wall.id)?.[0] : undefined
      return band && band.bottom <= 1e-9 ? [{ wall, band }] : []
    })
    levels.set(levelId, found)
  }
  return found
}

/** What of the bodies is walls: those standing on the floor, and those of the levels below; each as text too, without its brackets. */
interface WallBodies {
  own: Vec2[][]
  lower: Vec2[][]
  text: [own: string, lower: string]
}

const wallBodiesOf = new WeakMap<object, Map<string, WallBodies>>()

const inner = (rings: Vec2[][]) => JSON.stringify(rings).slice(1, -1)

function wallBodies(view: HouseDoc, levelId: Id, height: number): WallBodies {
  const rest = bodiesRest(view)
  let levels = wallBodiesOf.get(rest)
  if (!levels) wallBodiesOf.set(rest, (levels = new Map()))
  const key = `${levelId}|${height}`
  let found = levels.get(key)
  if (!found) {
    const open = openCornerEnds(view)
    const solid = (prism: Prism) =>
      prism.corners.every((corner) => (corner.bottom ?? prism.bottom) <= 1e-9 && (corner.top ?? prism.top) >= height - 1e-9)
    const own = standing(view, levelId)
      .filter(({ wall }) => !isHidden(view, 'wall', wall))
      .flatMap(({ wall, band }) =>
        // v56 (SPEC v56 rule 6): less what stands inside another wall's opening through more than one storey.
        clearPrisms(wallPrisms(wall, holesOf(view, wall.id), Math.min(height, band.top), band.ends, 0, null, open.get(wall.id) ?? []), clearOf(view, wall))
          .filter(solid)
          .map((prism) => prism.corners.map(({ x, z }) => ({ x, z }))),
      )
    const lower = lowerWallBodies(view, levelId, 0, height, open)
    levels.set(key, (found = { own, lower, text: [inner(own), inner(lower)] }))
  }
  return found
}

/** The solid railings standing on the floor and as high, each run's body. */
function railingBodies(view: HouseDoc, levelId: Id, height: number): Vec2[][] {
  return Object.values(view.railings).flatMap((railing) => {
    if (railing.levelId !== levelId || railing.kind !== 'solid' || (railing.base ?? 0) !== 0 || railing.height < height - 1e-9) return []
    return isHidden(view, 'railing', railing) ? [] : solidOutlines(view, railing).flatMap(convex)
  })
}

const bodiesOf = new WeakMap<HouseDoc, Map<string, Vec2[][]>>()

/**
 * The plan of every piece of the walls drawn on this level's floor that is solid from the floor up to `height`, as
 * drawn there: each a convex ring, a door, a window whose sill is lower or a corner window leaving its stretch open,
 * a wall lower than that left out. With them the solid railings standing on the floor and as high, each run's body
 * (SPEC v43 J3, Q5: solid railings fuse; bars, screens and glass stop at the face). And the walls of the levels below
 * rising past the floor as high, solid there (lowerWallBodies). Hidden ones draw nothing, so are left out. `height`:
 * what the side giving way to them reaches, a slab's (the default) or a platform's top.
 */
export function floorWallBodies(doc: HouseDoc, levelId: Id, height = STRIP): Vec2[][] {
  const view = houseView(doc)
  let levels = bodiesOf.get(view)
  if (!levels) bodiesOf.set(view, (levels = new Map()))
  const key = `${levelId}|${height}`
  let found = levels.get(key)
  if (!found) {
    const { own, lower } = wallBodies(view, levelId, height)
    levels.set(key, (found = [...own, ...railingBodies(view, levelId, height), ...lower]))
  }
  return found
}

/** A ring as convex rings: itself when it is convex, else split at a corner turning the other way (a run's body has four). */
function convex(ring: readonly Vec2[]): Vec2[][] {
  const turn = (i: number) => {
    const [a, b, c] = [ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]]
    return (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)
  }
  const sign = Math.sign(signedArea(ring))
  const reflex = ring.findIndex((_, i) => turn(i) * sign < -1e-12)
  if (reflex < 0 || ring.length !== 4) return [ring.map(({ x, z }) => ({ x, z }))]
  const at = (k: number) => ({ ...ring[(reflex + k) % 4] })
  return [
    [at(0), at(1), at(2)],
    [at(0), at(2), at(3)],
  ]
}

const keysOf = new WeakMap<HouseDoc, Map<string, string>>()

/** floorWallBodies as text, the same text while they are the same (for a hook's selector). */
export function floorWallBodiesKey(doc: HouseDoc, levelId: Id, height = STRIP): string {
  let levels = keysOf.get(doc)
  if (!levels) keysOf.set(doc, (levels = new Map()))
  const at = `${levelId}|${height}`
  let key = levels.get(at)
  if (key === undefined) {
    const view = houseView(doc)
    const [own, lower] = wallBodies(view, levelId, height).text
    levels.set(at, (key = `[${[own, inner(railingBodies(view, levelId, height)), lower].filter(Boolean).join(',')}]`))
  }
  return key
}

/** sin of the widest angle between a body's edge and a side for the edge to count as running along it */
const ALONG = 0.05

/**
 * The stretches of p→q, as fractions of it in order and not overlapping, that lie in one of these convex rings or on
 * its boundary, a face running along p→q counting up to BESIDE_TOUCH off it. A ring crossing p→q covers it exactly
 * where it does.
 */
export function besideStretches(bodies: readonly (readonly Vec2[])[], p: Vec2, q: Vec2): [number, number][] {
  const d = { x: q.x - p.x, z: q.z - p.z }
  const length = Math.hypot(d.x, d.z)
  if (length < 1e-9 || !bodies.length) return []
  const [x0, x1, z0, z1] = [Math.min(p.x, q.x) - BESIDE_TOUCH, Math.max(p.x, q.x) + BESIDE_TOUCH, Math.min(p.z, q.z) - BESIDE_TOUCH, Math.max(p.z, q.z) + BESIDE_TOUCH]
  const found: [number, number][] = []
  for (const ring of bodies) {
    if (ring.length < 3 || ring.every((c) => c.x < x0) || ring.every((c) => c.x > x1) || ring.every((c) => c.z < z0) || ring.every((c) => c.z > z1)) continue
    const centre = { x: ring.reduce((s, c) => s + c.x, 0) / ring.length, z: ring.reduce((s, c) => s + c.z, 0) / ring.length }
    let [from, to] = [0, 1]
    for (let i = 0; i < ring.length && from < to; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      const edge = Math.hypot(b.x - a.x, b.z - a.z)
      if (edge < 1e-9) continue
      // The edge's normal into the ring, and how far outside it a point may be: BESIDE_TOUCH for an edge along p→q.
      let n = { x: -(b.z - a.z) / edge, z: (b.x - a.x) / edge }
      if ((centre.x - a.x) * n.x + (centre.z - a.z) * n.z < 0) n = { x: -n.x, z: -n.z }
      const slack = Math.abs(d.x * n.x + d.z * n.z) / length < ALONG ? BESIDE_TOUCH : 0
      // In the half-plane where (p + t·d - a)·n >= -slack.
      const start = (p.x - a.x) * n.x + (p.z - a.z) * n.z + slack
      const rate = d.x * n.x + d.z * n.z
      if (Math.abs(rate) < 1e-12) {
        if (start < 0) from = to
        continue
      }
      const t = -start / rate
      if (rate > 0) from = Math.max(from, t)
      else to = Math.min(to, t)
    }
    if (to - from > 1e-9) found.push([from, to])
  }
  found.sort(([s], [t]) => s - t)
  const merged: [number, number][] = []
  for (const [s, t] of found) {
    const last = merged.at(-1)
    if (last && s <= last[1] + 1e-9) last[1] = Math.max(last[1], t)
    else merged.push([s, t])
  }
  return merged
}

const boxesOf = new WeakMap<readonly Vec2[][], Box[]>()

/**
 * v56: picks of these bodies the ones that can take a stretch of one of these sides (besideStretches leaves the others out by the
 * same boxes), and gives the same array while they are the same: a wall moved elsewhere in the storey leaves a slab as it was.
 */
export function nearSides(): (bodies: Vec2[][], sides: readonly (readonly [Vec2, Vec2])[]) => Vec2[][] {
  const kept = new WeakMap<readonly (readonly [Vec2, Vec2])[], { from: Vec2[][]; key: string; found: Vec2[][] }>()
  return (bodies, sides) => {
    const was = kept.get(sides)
    if (was?.from === bodies) return was.found
    let boxes = boxesOf.get(bodies)
    if (!boxes) boxesOf.set(bodies, (boxes = bodies.map(boxOf)))
    const lines = sides.map((side): Box => {
      const [x0, z0, x1, z1] = boxOf(side)
      return [x0 - BESIDE_TOUCH, z0 - BESIDE_TOUCH, x1 + BESIDE_TOUCH, z1 + BESIDE_TOUCH]
    })
    const all = boxOf(lines.flatMap(([x0, z0, x1, z1]) => [{ x: x0, z: z0 }, { x: x1, z: z1 }]))
    const near = bodies.filter((_, i) => overlaps(boxes[i], all) && lines.some((line) => overlaps(boxes[i], line)))
    const key = JSON.stringify(near)
    const found = was?.key === key ? was.found : near
    kept.set(sides, { from: bodies, key, found })
    return found
  }
}

/** a glass floor (as materials' isGlassFloor, kept out of this geometry) */
const isGlass = (finish: FloorFinish) => finish.kind === 'glass'

/** how far apart the points a wall's rest is tried at lie along each edge of its pieces, at most */
const SAMPLE = 0.25
/** how far inside a piece's edge those points lie */
const INSET = 0.001

/** What of a wall's rest is drawn, on the plan: polygons, each an outline and its holes; none when it all gives way. */
export type RestLeft = Vec2[][][]

const restsOf = new WeakMap<HouseDoc, Map<Id, RestLeft>>()

/**
 * The walls of the upper levels whose rest gives way, in whole or in part, to what fills its strip: the level's slabs,
 * the rooms' (where no void or stair opens them) and the floors drawn flat on the level (where no stair opens them),
 * the walls of the levels below drawn through the strip (throughWallBodies: the walls rising through the level,
 * which the slabs stop in, and a split level's lower walls), and the flat roofs of the level below that fill the
 * strip's whole height (a terrace as thick as the slab or thicker). Per wall, what of its rest is still drawn (none
 * when all of it stands on them); a wall standing on none of them is not in it and keeps its whole rest. Glass joins
 * only glass (SPEC v43 Q7): a glass slab fills nothing.
 */
export function wallRests(doc: HouseDoc): Map<Id, RestLeft> {
  const view = houseView(doc)
  let found = restsOf.get(view)
  if (found) return found
  found = new Map(
    view.levels.slice(1).flatMap(({ id }) => {
      const stairs = stairHoles(view, id)
      const drawn = drawnFlat(view, id)
      return [...keptRests([bodiesRest(view), id, JSON.stringify([stairs, drawn])], view, id, stairs, drawn)]
    }),
  )
  restsOf.set(view, found)
  return found
}

/** v55: a change of a stair or a railing leaves a level's rests as they were, unless it changes the stairs' holes in it; v57: or the outlines of its floors. */
const keptRests = byList((_, view: HouseDoc, levelId: Id, stairs: Vec2[][], drawn: Vec2[][]) => levelRests(view, levelId, stairs, drawn))

/** The outlines of the floors drawn flat on a level, glass ones left out. A stair's hole by an opening through the floor changes them too (floorsRest). */
const drawnFlat = (view: HouseDoc, levelId: Id): Vec2[][] =>
  Object.values(view.floors)
    .filter((floor) => floor.levelId === levelId && floor.height === 0 && floor.nodes.length >= 3 && !isHidden(view, 'floor', floor) && !isGlass(floor.finish))
    // The outline each floor is drawn with, worked out once per doc (drawnOf): the floors' meshes ask for it too.
    .map((floor) => drawnOf(view, floor))

/** The rests of one level's walls. `stairs`: the holes of the stairs into it, all that is read of them; of railings, nothing is. `drawn`: drawnFlat. */
function levelRests(view: HouseDoc, levelId: Id, stairs: Vec2[][], drawn: Vec2[][]): Map<Id, RestLeft> {
  const found = new Map<Id, RestLeft>()
  const walls = standing(view, levelId)
  if (walls.length) {
    const rooms = roomsFor(view, levelId)
    const outlines = levelSlabOutlines(view, levelId).filter((_, i) => !isGlass(roomLook(view, levelId, rooms[i]).floor))
    const holes = [...stairs, ...voidHoles(view, levelId)]
    const tall = [...throughWallBodies(view, levelId), ...terraces(view, levelId), ...windowBodies([...throughPieces(view, levelId), ...tallWindowPieces(view, levelId)])]
    // v56: each wall asks only the rings by it, and is asked for again only when one of them or the wall itself is another: all of the
    // storey's walls were clipped by all of its rings whenever one wall moved.
    const asked = [outlines, holes, drawn, stairs, tall].map((rings) => rings.map((ring) => ({ ring, box: boxOf(ring) })))
    for (const { wall, band } of walls) {
      const pieces = wallPrisms(wall, [], SLAB_THICKNESS, band.ends, 0).map((prism) => prism.corners.map(({ x, z }) => ({ x, z })))
      if (!pieces.length) continue
      const box = boxOf(pieces.flat())
      const [slabs, open, floors, stairwells, bodies] = asked.map((rings) => rings.filter((one) => overlaps(one.box, box)).map(({ ring }) => ring.map(({ x, z }) => ({ x, z }))))
      const left = restLeft(pieces, { slabs, open, floors, stairwells, bodies })
      if (left) found.set(wall.id, left)
    }
  }
  return found
}

/** What may fill a rest's strip by a wall, rings on the plan: slabs less what is open in them, floors less their stairwells, and bodies. */
interface Filling {
  slabs: Vec2[][]
  open: Vec2[][]
  floors: Vec2[][]
  stairwells: Vec2[][]
  bodies: Vec2[][]
}

/** What is left of a wall's rest, given as its convex `pieces`; null when all of it is, or the clipper gave up on it. */
const restLeft = byText((pieces: Vec2[][], filling: Filling): RestLeft | null => {
  const { slabs, open, floors, stairwells, bodies } = filling
  const inOne = (rings: readonly Vec2[][], p: Vec2) => rings.some((ring) => pointInPolygon(p, ring))
  const hits = pieces.flatMap(samplesIn).map((p) => (inOne(slabs, p) && !inOne(open, p)) || (inOne(floors, p) && !inOne(stairwells, p)) || inOne(bodies, p))
  if (!hits.some(Boolean)) return null
  // Every outline that bounds what fills it: one entering a piece between the points it is tested at (a void
  // narrower than SAMPLE) leaves part of it bare.
  const bounds = Object.values(filling).flat()
  if (hits.every(Boolean) && !pieces.some((piece) => bounds.some((ring) => enters(ring, piece)))) return []
  const [rooms, drawn] = [minus(slabs, open), minus(floors, stairwells)]
  const left = rooms && drawn && minus(pieces, [], [...rooms, ...drawn, ...bodies.map((ring) => [ring])])
  return left && left.map(([outline, ...inner]) => [withoutHairs(outline), ...inner]).filter(([outline]) => outline.length)
})

/** The walls whose rest gives way in whole (wallRests with nothing left). */
export function coveredRests(doc: HouseDoc): Set<Id> {
  return new Set([...wallRests(doc)].filter(([, left]) => !left.length).map(([id]) => id))
}

/** wallRests of one wall as text: '' for its whole rest, else what is left of it (the same text while it is the same). */
export function wallRestKey(doc: HouseDoc, wallId: Id): string {
  const left = wallRests(doc).get(wallId)
  return left ? JSON.stringify(left) : ''
}

/** the clipper's grid, per metre: a tenth of a millimetre */
const GRID = 10000
/** two corners each put on that grid come off by half its diagonal at most: what is narrower than both together may be no more than that */
const HAIR = Math.SQRT2 / GRID

/** How wide a triangle is, across its longest side. */
function triangleWidth(p: Vec2, q: Vec2, r: Vec2): number {
  const longest = Math.max(Math.hypot(q.x - p.x, q.z - p.z), Math.hypot(r.x - q.x, r.z - q.z), Math.hypot(p.x - r.x, p.z - r.z))
  return longest && Math.abs((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)) / longest
}

/**
 * v56: the outline of a piece left of a rest without the hairs the clipper leaves along an edge askew to its grid, on their own or as
 * a tail of the piece; empty when it was no more than that. On the plan they are nothing, but they stand as high as the slab: metres
 * of the wall's colour a hair in front of the slab's edge. A corner goes when it is the tip of a sliver narrower than HAIR,
 * and not when it is blunt: those of a wall bent a little would all go, one after the other.
 */
function withoutHairs(outline: readonly Vec2[]): Vec2[] {
  const left = [...outline]
  for (let i = 0, kept = 0; kept < left.length; ) {
    if (left.length < 3) return []
    const at = i % left.length
    const [before, corner, after] = [left.at(at - 1)!, left[at], left[(at + 1) % left.length]]
    const [p, q] = [before, after].map(({ x, z }) => ({ x: x - corner.x, z: z - corner.z }))
    if (p.x * q.x + p.z * q.z > 0 && triangleWidth(before, corner, after) <= HAIR) {
      left.splice(at, 1)
      // The one before it may be a tip now.
      i = at + left.length - 1
      kept = 0
    } else {
      i = at + 1
      kept++
    }
  }
  return left
}

/**
 * The union of `rings` less the union of `holes` and of the polygons `less`, as polygons (an outline and its holes,
 * first points not repeated). On the clipper's grid, with every corner given put back where it was. Null when the
 * clipper gives up (and whatever asked keeps what it had).
 */
function minus(rings: readonly (readonly Vec2[])[], holes: readonly (readonly Vec2[])[], less: readonly (readonly (readonly Vec2[])[])[] = []): Vec2[][][] | null {
  if (!rings.length) return []
  const given = new Map<string, Vec2>()
  const grid = (ring: readonly Vec2[]): [number, number][] =>
    ring.map((p) => {
      const q: [number, number] = [Math.round(p.x * GRID), Math.round(p.z * GRID)]
      if (!given.has(`${q[0]},${q[1]}`)) given.set(`${q[0]},${q[1]}`, p)
      return q
    })
  const back = ([x, z]: readonly [number, number]): Vec2 => {
    const p = Number.isInteger(x) && Number.isInteger(z) ? given.get(`${x},${z}`) : undefined
    return p ? { x: p.x, z: p.z } : { x: x / GRID, z: z / GRID }
  }
  try {
    const [first, ...others] = rings.map((ring) => [grid(ring)] as Polygon)
    const whole = polygonClipping.union(first, ...others)
    const cut = [...holes.map((ring) => [grid(ring)] as Polygon), ...less.map((polygon) => polygon.map(grid) as Polygon)]
    const left = cut.length ? polygonClipping.difference(whole, ...cut) : whole
    return left.map((polygon) => polygon.map((ring) => ring.slice(1).map(back))).filter((polygon) => Math.abs(signedArea(polygon[0])) > 1e-6)
  } catch {
    return null
  }
}

/** The outlines of the flat roofs of the level below this one that fill its slabs' thickness from bottom to top. */
export function terraces(view: HouseDoc, levelId: Id): Vec2[][] {
  const below = view.levels[levelIndex(view, levelId) - 1]
  if (!below) return []
  const floor = levelBase(view, levelId)
  return Object.values(view.roofs)
    .filter((roof) => {
      if (roof.levelId !== below.id || drawnStyle(roof) !== 'flat' || isHidden(view, 'roof', roof)) return false
      const bottom = levelTop(view, below.id) + (roof.baseOffset ?? 0)
      return bottom <= floor - SLAB_THICKNESS + 1e-6 && bottom + (roof.slabThickness ?? FLAT_THICKNESS) >= floor - 1e-6
    })
    .map((roof) => flatRoofOutline(view, roof))
}

/**
 * v44 (SPEC v44 D4): the plan of the pieces of wall windows run up out of into a level (throughPieces), a convex ring
 * for each straight piece of each, a hair wider than its body: the walls standing over them leave out their rest there,
 * where the glass runs through the floor.
 */
function windowBodies(pieces: readonly Wall[]): Vec2[][] {
  // v56 (SPEC v56 rule 6): with nothing left between a curved one's pieces: the walls over them would leave a sliver of their rest at every joint.
  return pieces.flatMap((wall) => (arcLength(wall) < 1e-9 ? [] : bodyAlong(wall, 0, arcLength(wall), BESIDE_TOUCH)))
}

const throughOf = new WeakMap<object, Map<Id, Vec2[][]>>()

/**
 * The plan of every piece of the walls of the levels below drawn through this level's slabs' whole thickness (under
 * its floor): the walls rising through it, and on a split level the lower walls still standing at its height. Each a
 * convex ring; an opening there leaves its stretch out, a hidden wall draws nothing. The slabs' sides give way to them
 * below the floor and the walls' rests over them, as above the floor to the walls standing on it (floorWallBodies).
 */
export function throughWallBodies(doc: HouseDoc, levelId: Id): Vec2[][] {
  const view = houseView(doc)
  const rest = bodiesRest(view)
  let levels = throughOf.get(rest)
  if (!levels) throughOf.set(rest, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) levels.set(levelId, (found = lowerWallBodies(view, levelId, -SLAB_THICKNESS, 0)))
  return found
}

/**
 * The plan of every piece of the walls of the levels below that is solid from `from` to `to` above this level's floor
 * (under it when negative): each a convex ring, an opening there leaving its stretch out, a hidden wall nothing. `open`:
 * the corner windows' open ends (openCornerEnds), above the floor.
 */
function lowerWallBodies(view: HouseDoc, levelId: Id, from: number, to: number, open?: Map<Id, OpenEnd[]>): Vec2[][] {
  const found: Vec2[][] = []
  const index = levelIndex(view, levelId)
  if (index < 1) return found
  const bands = wallBands(view, levelId)
  const floor = levelBase(view, levelId)
  for (const wall of Object.values(view.walls)) {
    if (levelIndex(view, wall.levelId) >= index || isHidden(view, 'wall', wall)) continue
    // The zone, from the wall's own bottom.
    const own = levelBase(view, wall.levelId) + bottomOf(wall)
    const [low, high] = [floor + from - own, floor + to - own]
    const middle = (low + high) / 2
    const band = bands.get(wall.id)?.find((b) => b.bottom <= middle && middle <= b.top)
    if (!band || band.bottom > low + 1e-9 || band.top < high - 1e-9) continue
    const solid = (prism: Prism) => prism.corners.every((c) => (c.bottom ?? prism.bottom) <= low + 1e-9 && (c.top ?? prism.top) >= high - 1e-9)
    const prisms = open
      ? wallPrisms(wall, holesOf(view, wall.id), band.top, band.ends, band.bottom, null, open.get(wall.id) ?? [])
      : wallPrisms(wall, holesOf(view, wall.id), band.top, band.ends, band.bottom)
    for (const prism of clearPrisms(prisms, clearOf(view, wall))) if (solid(prism)) found.push(prism.corners.map(({ x, z }) => ({ x, z })))
  }
  return found
}

type Box = [minX: number, minZ: number, maxX: number, maxZ: number]
function boxOf(points: readonly Vec2[]): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of points) {
    box[0] = Math.min(box[0], p.x)
    box[1] = Math.min(box[1], p.z)
    box[2] = Math.max(box[2], p.x)
    box[3] = Math.max(box[3], p.z)
  }
  return box
}
const overlaps = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

/**
 * Whether the outline `ring` passes into the convex `piece`: a corner of it inside by more than INSET, or an edge of
 * it crossing one of the piece's (an outline along the piece's edge, or touching it at a corner, does not).
 */
function enters(ring: readonly Vec2[], piece: readonly Vec2[]): boolean {
  const side = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)
  const edges = (points: readonly Vec2[]) => points.map((p, i) => [p, points[(i + 1) % points.length]] as const)
  const fromEdge = (p: Vec2, [q, r]: readonly [Vec2, Vec2]) => Math.abs(side(q, r, p)) / (Math.hypot(r.x - q.x, r.z - q.z) || 1)
  if (ring.some((p) => pointInPolygon(p, piece) && edges(piece).every((edge) => fromEdge(p, edge) > INSET))) return true
  return edges(ring).some(([p, q]) =>
    edges(piece).some(([r, s]) => {
      const [d1, d2, d3, d4] = [side(p, q, r), side(p, q, s), side(r, s, p), side(r, s, q)]
      return ((d1 > 1e-12 && d2 < -1e-12) || (d1 < -1e-12 && d2 > 1e-12)) && ((d3 > 1e-12 && d4 < -1e-12) || (d3 < -1e-12 && d4 > 1e-12))
    }),
  )
}

/** Points just inside a convex ring, along every edge (its corners included) and at its middle. */
function samplesIn(ring: readonly Vec2[]): Vec2[] {
  const centre = { x: ring.reduce((s, c) => s + c.x, 0) / ring.length, z: ring.reduce((s, c) => s + c.z, 0) / ring.length }
  const points = [centre]
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) return
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    let n = { x: -u.z, z: u.x }
    if ((centre.x - a.x) * n.x + (centre.z - a.z) * n.z < 0) n = { x: -n.x, z: -n.z }
    const count = Math.max(1, Math.ceil(length / SAMPLE))
    for (let k = 0; k <= count; k++) {
      // Along the edge, held INSET off its ends, INSET in from it, and INSET on towards the middle: at a sharp corner
      // the first two alone can land back on the neighbouring edge.
      const s = Math.min(length - INSET, Math.max(INSET, (length * k) / count))
      const point = { x: a.x + u.x * s + n.x * INSET, z: a.z + u.z * s + n.z * INSET }
      const towards = Math.hypot(centre.x - point.x, centre.z - point.z)
      const step = towards > INSET ? INSET / towards : 0
      points.push({ x: point.x + (centre.x - point.x) * step, z: point.z + (centre.z - point.z) * step })
    }
  })
  return points
}
