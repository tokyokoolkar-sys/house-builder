// v42 (SPEC v42 rules F2-F4): how a drawn floor and a level's slabs meet the walls under them and the parts beside
// them, so that nothing stops short of a wall's face and no two surfaces lie in one plane. Pure.
import polygonClipping from 'polygon-clipping'
import { pointInPolygon } from '../../core/geometry'
import { levelIndex } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { byText } from '../../core/byText'
import { restOf } from '../../core/untouched'
import { windowsThroughFloor, type ThroughWindow } from '../openings/throughWindows'
import { roomsFor } from '../walls/useRooms'
import { floorOutline } from './floorOutline'
import { drawnOutline, overlapsRoom } from './flush'
import { glassRoom, roomWalls, SLAB_PROUD, slabOutline, tallInto } from './slab'

/** Per doc (v55: but for its stairs and railings, which are not read), each level's slab outlines: every solid railing, drawn floor and roof of the level asks on every change. */
const slabsOf = new WeakMap<object, Map<Id, Vec2[][]>>()

/**
 * The room slabs of a level as their outlines (slabOutline): none on the ground, which has no slab. Worked out once per
 * doc (a doc is not changed in place once asked, as `remembered` says); the rings are shared, not to be changed.
 */
export function levelSlabOutlines(doc: HouseDoc, levelId: Id): Vec2[][] {
  if (levelIndex(doc, levelId) < 1) return []
  const rest = restOf(doc)
  let levels = slabsOf.get(rest)
  if (!levels) slabsOf.set(rest, (levels = new Map()))
  let outlines = levels.get(levelId)
  if (!outlines) {
    const tall = tallInto(doc, levelId)
    levels.set(levelId, (outlines = roomsFor(doc, levelId).map((room) => slabOutline(room.polygon, tall, roomWalls(doc, room.wallIds), glassRoom(doc, levelId, room)))))
  }
  return outlines
}

/** True when a flat drawn floor covers part of a room of its level: a finish patch, standing over the room's floor. */
export function isPatch(doc: HouseDoc, floor: Pick<FloorShape, 'levelId' | 'nodes' | 'bulges' | 'height'>): boolean {
  return floor.height === 0 && overlapsRoom(roomsFor(doc, floor.levelId), floorOutline(floor))
}

/**
 * The level's slabs under a patch on an upper level (F3): there it is drawn as a pad on them, from the level's floor up,
 * so its underside never lies in theirs; past them, as a slab of its own under the pad. None for any other floor.
 */
export function patchSlabs(doc: HouseDoc, floor: FloorShape): Vec2[][] {
  return remembered(doc, `patch:${floor.id}`, floor, () => (isPatch(doc, floor) ? levelSlabOutlines(doc, floor.levelId) : []))
}

/**
 * What is cut out of a drawn floor's meshes besides the stair holes. F3: on an upper level, a flat floor that covers no
 * room (a terrace, a balcony) loses what lies over the level's own slabs, so its edge meets theirs. F4: of the floors of
 * its level standing at its height (the same `height`, and for a flat one the same kind, patch or not), every later one
 * in the document is drawn where they overlap, so this one loses that. None for a floor nothing overlaps.
 */
export function floorCuts(doc: HouseDoc, floor: FloorShape): Vec2[][] {
  return remembered(doc, `floor:${floor.id}`, floor, () => {
    const own = boxOf(drawnOf(doc, floor))
    const patch = isPatch(doc, floor)
    const cuts: Vec2[][] = []
    if (floor.height === 0 && !patch) cuts.push(...levelSlabOutlines(doc, floor.levelId))
    // v56 (SPEC v56 rule 6): and what lies inside an opening that goes on through this floor.
    if (floor.height === 0) cuts.push(...windowCuts(windowsThroughFloor(doc, floor.levelId), drawnOf(doc, floor)))
    let later = false
    for (const other of Object.values(doc.floors)) {
      if (other.id === floor.id) {
        later = true
        continue
      }
      // A hidden floor is not drawn, so it takes nothing from the floors under it.
      if (!later || other.levelId !== floor.levelId || other.height !== floor.height || isHidden(doc, 'floor', other)) continue
      if (floor.height === 0 && isPatch(doc, other) !== patch) continue
      cuts.push(drawnOf(doc, other))
    }
    // What lies clear of the floor cuts nothing: left out, so the meshes cut only what they meet.
    return cuts.filter((cut) => touches(own, boxOf(cut)))
  })
}

/** A floor's drawn outline (drawnOutline), worked out once per doc for a stored floor: every floor of its level asks. */
export function drawnOf(doc: HouseDoc, floor: FloorShape): Vec2[] {
  return remembered(doc, `drawn:${floor.id}`, floor, () => [drawnOutline(doc, floor)])[0]
}

type Box = [minX: number, minZ: number, maxX: number, maxZ: number]
const boxOf = (points: readonly Vec2[]): Box =>
  points.reduce<Box>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.z), Math.max(b[2], p.x), Math.max(b[3], p.z)], [Infinity, Infinity, -Infinity, -Infinity])
/** the boxes overlap or come within a centimetre */
const touches = (a: Box, b: Box) => a[0] <= b[2] + 0.01 && b[0] <= a[2] + 0.01 && a[1] <= b[3] + 0.01 && b[1] <= a[3] + 0.01

/** Per doc (every commit makes a new one; v55: but for stairs and railings, which no answer may read), what was worked out for a stored part, by key: the selectors of every floor and roof ask on every change. */
const memo = new WeakMap<object, Map<string, Vec2[][]>>()

/**
 * The answer for this key under this doc, worked out once. Only for a part as stored in the doc: a part being dragged
 * (not the stored object) is worked out each time. A doc must not be changed in place once asked (commits clone it).
 */
export function remembered(doc: HouseDoc, key: string, part: object, work: () => Vec2[][]): Vec2[][] {
  // The key starts with the part's kind and id: 'floor:<id>', 'patch:<id>', 'drawn:<id>', 'roof:<id>:<more>'.
  const [kind, id] = key.split(':') as ['floor' | 'roof' | 'patch' | 'drawn', string]
  const stored = kind === 'roof' ? doc.roofs[id] : doc.floors[id]
  if (stored !== part) return work()
  const rest = restOf(doc)
  let answers = memo.get(rest)
  if (!answers) memo.set(rest, (answers = new Map()))
  let answer = answers.get(key)
  if (!answer) answers.set(key, (answer = work()))
  return answer
}

/** True when every point of `inner` lies in or on `outer` and its middle is inside: a room nested in another. */
function nestedIn(inner: readonly Vec2[], outer: readonly Vec2[]): boolean {
  const probe = inner.reduce((sum, p) => ({ x: sum.x + p.x / inner.length, z: sum.z + p.z / inner.length }), { x: 0, z: 0 })
  return pointInPolygon(probe, outer) && inner.every((p) => pointInPolygon(p, outer) || outer.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-6) || onRing(p, outer))
}

function onRing(p: Vec2, ring: readonly Vec2[]): boolean {
  return ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const length2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2
    const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length2))
    return Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z) < 1e-6
  })
}

/** the area of a slab in an opening, m², under which nothing of it stands there: what the clipper's grid may leave */
const NOTHING = 1e-6
/** how far past a wall's face a slab is cut away there, so that no sliver is left along it */
const PAST = 0.001

/**
 * v56 (SPEC v56 rule 6): what is cut out of a slab or a floor of this outline where it lies in the wall of an opening that goes
 * on through its level's floor (windowsThroughFloor): the stub its edge leaves there beside a wall, say. Its edge along the
 * opening stays where slabOutline puts it, `lip` inside the wall's face. None for a slab that lies in none.
 */
export function windowCuts(windows: readonly ThroughWindow[], outline: readonly Vec2[], lip = SLAB_PROUD): Vec2[][] {
  return windows.flatMap(({ body }) => {
    // The sides it lies along, read past each face at the middle of the opening.
    const [a, b, c, d] = body[Math.floor(body.length / 2)]
    const beyond = (p: Vec2, q: Vec2, from: Vec2) => {
      const [middle, across] = [{ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }, { x: p.x - from.x, z: p.z - from.z }]
      const length = Math.hypot(across.x, across.z)
      return pointInPolygon({ x: middle.x + (across.x / length) * 0.01, z: middle.z + (across.z / length) * 0.01 }, outline)
    }
    const [left, right] = [beyond(a, b, d), beyond(d, c, a)]
    return body.flatMap((ring) => {
      const moved = (p: Vec2, away: Vec2, by: number): Vec2 => {
        const length = Math.hypot(p.x - away.x, p.z - away.z)
        return { x: p.x + ((p.x - away.x) / length) * by, z: p.z + ((p.z - away.z) / length) * by }
      }
      const [l, r] = [left ? -lip : PAST, right ? -lip : PAST]
      const cut = [moved(ring[0], ring[3], l), moved(ring[1], ring[2], l), moved(ring[2], ring[1], r), moved(ring[3], ring[0], r)]
      return shared(outline, cut) > NOTHING ? [cut] : []
    })
  })
}

/** The area two outlines share, m²; none when the clipper gives up. */
function shared(a: readonly Vec2[], b: readonly Vec2[]): number {
  if (!touches(boxOf(a), boxOf(b))) return 0
  const grid = (ring: readonly Vec2[]): [number, number][] => ring.map((p) => [Math.round(p.x * GRID), Math.round(p.z * GRID)])
  const area = (ring: readonly (readonly [number, number])[]) => Math.abs(ring.reduce((sum, [x, z], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z, 0)) / 2
  try {
    return polygonClipping.intersection([grid(a)], [grid(b)]).reduce((sum, [outer, ...holes]) => sum + area(outer) - holes.reduce((all, hole) => all + area(hole), 0), 0) / GRID ** 2
  } catch {
    return 0
  }
}

/** 0.1 mm steps, as the slab's finer grid: whole numbers keep the clipper from giving up. */
const GRID = 10000
let warned = false

/** The outer rings of a less b. A piece's hole would be b's inside, which only a nested b has, so holes are left out. v56: kept (byText). */
const minus = byText((a: readonly Vec2[], b: readonly Vec2[]): Vec2[][] => {
  const grid = (ring: readonly Vec2[]): [number, number][] => ring.map((p) => [Math.round(p.x * GRID), Math.round(p.z * GRID)])
  try {
    return polygonClipping.difference([grid(a)], [grid(b)]).map(([outer]) => outer.slice(1).map(([x, z]) => ({ x: x / GRID, z: z / GRID })))
  } catch (error) {
    if (!warned) console.warn("Two rooms' slabs could not be fitted where they meet; they overlap there", error)
    warned = true
    return []
  }
})

/**
 * What is cut out of one room's slab where it meets the level's other rooms (SPEC v42 rule F3): a neighbour's room
 * (its outline on the walls' centre lines), so two rooms' slabs meet on the line of the wall between them instead of
 * each reaching the other's side of it; and where both reach past every room (along an outer wall, at the junction),
 * the earlier room's slab, so the later one gives way. A room nested inside this one: its whole slab, which stands
 * there instead. Nothing of a room this one is nested in.
 */
export function roomSlabCuts(rooms: readonly { polygon: readonly Vec2[]; slab: readonly Vec2[] }[], index: number): Vec2[][] {
  const own = rooms[index]
  const box = boxOf([...own.polygon, ...own.slab])
  return rooms.flatMap((other, j) => {
    // v56: a room clear of this one cuts nothing and lies in neither: the clipper went through the whole storey for each of its slabs.
    if (j === index || !touches(box, boxOf([...other.polygon, ...other.slab]))) return []
    if (nestedIn(other.polygon, own.polygon)) return [[...other.slab]]
    if (nestedIn(own.polygon, other.polygon)) return []
    return j < index ? [[...other.polygon], ...minus(other.slab, own.polygon).map((ring) => [...ring])] : [[...other.polygon]]
  })
}
