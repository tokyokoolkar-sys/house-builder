// v46 (SPEC v46 rules 21-23): Smooth blend across floors. Floors on one level, drawn, Smooth blend on, at one height,
// whose outlines touch or overlap, chained, fuse: their union is rounded (rule 18, each corner by the larger Roundness
// of the floors its two runs lie on) and each floor draws its share of it. A floor with no such neighbour rounds alone
// (roundFloor). Either way a corner against a wall, or against a floor that does not fuse with it, stays square.
import polygonClipping, { type MultiPolygon, type Pair, type Polygon } from 'polygon-clipping'
import { ON_WALL } from '../../core/constants'
import { isSimplePolygon, pointInPolygon, signedArea } from '../../core/geometry'
import { wallsOnLevel } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { joinedFootprints } from '../roofs/edgeSupports'
import { roundCornersDetail, type RoundedArc } from './roundCorners'
import { roundFloor, roundnessOf, type Blend } from './roundness'
import { dragHouse, isLatched, noteDragTime } from './blendDrag'
import { restingWalls } from './slab'

/** A floor's outline before any rounding in a house (flush grownOutline): what the group's union is made of. */
export type Grow = (doc: HouseDoc, floor: FloorShape) => Vec2[]

/** A floor as drawnOutline is asked for it: stored, a drag's preview of one, or a floor not yet made. */
export type BlendAsked = Pick<FloorShape, 'levelId' | 'nodes' | 'bulges' | 'smooth'> & { id?: Id; height?: number } & Blend

/** 0.1 mm steps: whole numbers keep the clipper from giving up on edges that run through each other's corners */
const GRID = 10000
/** heights this close are one (rule 21) */
const SAME_HEIGHT = 0.001
/** outlines this close touch (rule 21) */
const TOUCH = 0.001
/** the union's points this close are one: the clipper's grid leaves slivers that would read as corners */
const MERGE = 0.001
/** a point this near the line through its neighbours lies on it */
const STRAIGHT = 0.00005
/** how far along a run from its corner the floor it runs along is read */
const PROBE = 0.005
/** a probe this near a floor's outline lies on it */
const ON_EDGE = 0.0005

const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const len = (v: Vec2) => Math.hypot(v.x, v.z)
const toGrid = (ring: readonly Vec2[]): Pair[] => ring.map((p) => [Math.round(p.x * GRID), Math.round(p.z * GRID)])
/** a clipper ring (closed: its last point is its first) back on the plan, without the repeat */
const fromGrid = (ring: readonly Pair[]): Vec2[] => ring.slice(0, -1).map(([x, z]) => ({ x: x / GRID, z: z / GRID }))

const warned = new Set<string>()
function warnOnce(message: string, error?: unknown): void {
  if (warned.has(message)) return
  warned.add(message)
  console.warn(message, error)
}

function box(points: readonly Vec2[]): [number, number, number, number] {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, z } of points) [x0, x1, z0, z1] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z)]
  return [x0, x1, z0, z1]
}
const boxesMeet = (a: readonly Vec2[], b: readonly Vec2[], margin: number) => {
  const [ax0, ax1, az0, az1] = box(a)
  const [bx0, bx1, bz0, bz1] = box(b)
  return ax0 <= bx1 + margin && ax1 >= bx0 - margin && az0 <= bz1 + margin && az1 >= bz0 - margin
}

/** distance from p to the segment a-b */
function offSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub(b, a)
  const l2 = ab.x * ab.x + ab.z * ab.z
  const f = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.z - a.z) * ab.z) / l2)) : 0
  return Math.hypot(p.x - a.x - ab.x * f, p.z - a.z - ab.z * f)
}
/** distance from p to the ring's edges */
const offEdges = (p: Vec2, ring: readonly Vec2[]) => ring.reduce((best, a, i) => Math.min(best, offSegment(p, a, ring[(i + 1) % ring.length])), Infinity)
/** distance from p to the ring: 0 inside it */
const offRing = (p: Vec2, ring: readonly Vec2[]) => (pointInPolygon(p, ring) ? 0 : offEdges(p, ring))

function crosses(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const side = (p: Vec2, q: Vec2, r: Vec2) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)
  return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0
}

/** Two outlines that overlap, or come within TOUCH of each other anywhere. */
export function touching(a: readonly Vec2[], b: readonly Vec2[]): boolean {
  if (a.length < 3 || b.length < 3 || !boxesMeet(a, b, TOUCH)) return false
  if (pointInPolygon(a[0], b) || pointInPolygon(b[0], a)) return true
  for (let i = 0; i < a.length; i++) {
    const [p, q] = [a[i], a[(i + 1) % a.length]]
    for (let j = 0; j < b.length; j++) {
      const [r, s] = [b[j], b[(j + 1) % b.length]]
      if (crosses(p, q, r, s) || Math.min(offSegment(p, r, s), offSegment(q, r, s), offSegment(r, p, q), offSegment(s, p, q)) <= TOUCH) return true
    }
  }
  return false
}

/** The union's ring tidied: points closer than MERGE made one, points on the line through their neighbours dropped. */
export function tidy(ring: readonly Vec2[]): Vec2[] {
  let out: Vec2[] = []
  for (const p of ring) if (!out.length || len(sub(p, out[out.length - 1])) > MERGE) out.push(p)
  while (out.length > 1 && len(sub(out[0], out[out.length - 1])) <= MERGE) out.pop()
  for (let changed = true; changed && out.length > 3; ) {
    changed = false
    const kept = out.filter((p, i) => offSegment(p, out[(i - 1 + out.length) % out.length], out[(i + 1) % out.length]) > STRAIGHT)
    if (kept.length !== out.length && kept.length >= 3) {
      out = kept
      changed = true
    }
  }
  return out
}

/** where along a-b (0 at a, 1 at b) the foot of p lies, kept to the segment */
const footAlong = (p: Vec2, a: Vec2, b: Vec2): number => {
  const ab = sub(b, a)
  const l2 = ab.x * ab.x + ab.z * ab.z
  return l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.z - a.z) * ab.z) / l2)) : 0
}

/**
 * The members with outlines a hair apart made to meet (rule 21). In doc order, each one's points that lie outside every
 * earlier member but within TOUCH of one's edge are put on that edge, and the earlier members' points that lie outside
 * it within TOUCH of its edges are put into them, so the two edges run together over the stretch they share. Earlier
 * members never move, so two outlines never trade places; overlapping ones are left as they are (the union joins them).
 */
function snapped(members: readonly Member[]): Member[] {
  const done: Member[] = []
  for (const m of members) {
    const near = done.filter((o) => boxesMeet(o.outline, m.outline, TOUCH))
    if (!near.length) {
      done.push(m)
      continue
    }
    let changed = false
    const ring = m.outline.map((p) => {
      if (near.some((o) => pointInPolygon(p, o.outline))) return p
      let best: Vec2 | null = null
      let gap = TOUCH
      for (const o of near) {
        for (let i = 0; i < o.outline.length; i++) {
          const [a, b] = [o.outline[i], o.outline[(i + 1) % o.outline.length]]
          const d = offSegment(p, a, b)
          if (d > 0 && d <= gap) {
            const f = footAlong(p, a, b)
            best = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }
            gap = d
          }
        }
      }
      if (best) changed = true
      return best ?? p
    })
    // The earlier members' points beside its edges, put into them in order along each edge.
    const into = new Map<number, { f: number; p: Vec2 }[]>()
    for (const o of near) {
      for (const q of o.outline) {
        if (pointInPolygon(q, ring)) continue
        let [edge, gap, at] = [-1, TOUCH, 0]
        for (let i = 0; i < ring.length; i++) {
          const [a, b] = [ring[i], ring[(i + 1) % ring.length]]
          const d = offSegment(q, a, b)
          const f = footAlong(q, a, b)
          if (d > 0 && d <= gap && f > 0 && f < 1) [edge, gap, at] = [i, d, f]
        }
        if (edge >= 0) into.set(edge, [...(into.get(edge) ?? []), { f: at, p: q }])
      }
    }
    const outline = into.size ? ring.flatMap((p, i) => [p, ...(into.get(i) ?? []).sort((u, v) => u.f - v.f).map((s) => s.p)]) : ring
    done.push(changed || into.size ? { ...m, outline } : m)
  }
  return done
}

/** The ring wound as `like` is. */
const woundAs = (ring: Vec2[], like: readonly Vec2[]): Vec2[] => (Math.sign(signedArea(ring)) === Math.sign(signedArea(like)) ? ring : ring.reverse())

interface Member {
  floor: FloorShape
  outline: Vec2[]
}

/** The floors drawn on the level (not hidden), each with its outline before rounding. */
function levelFloors(doc: HouseDoc, levelId: Id, grow: Grow): Member[] {
  return Object.values(doc.floors)
    .filter((f) => f.levelId === levelId && f.nodes.length >= 3 && !isHidden(doc, 'floor', f))
    .map((floor) => ({ floor, outline: grow(doc, floor) }))
}

/** The floor's group (rule 21): it and the floors chained to it by touching, every one blended at its height. Doc order. */
function groupOf(floor: FloorShape, all: readonly Member[]): Member[] {
  const pool = all.filter(({ floor: f }) => f.smoothBlend && Math.abs(f.height - floor.height) <= SAME_HEIGHT)
  const start = pool.find((m) => m.floor.id === floor.id)
  if (!start) return []
  const found = new Set([start])
  const queue = [start]
  while (queue.length) {
    const at = queue.shift()!
    for (const other of pool) {
      if (found.has(other) || !touching(at.outline, other.outline)) continue
      found.add(other)
      queue.push(other)
    }
  }
  return pool.filter((m) => found.has(m))
}

/** What keeps a corner square (rule 19, rule 21): the walls on the level, and the floors on it outside the group. */
function squareTest(doc: HouseDoc, levelId: Id, area: readonly Vec2[], outsiders: readonly Member[]): ((p: Vec2) => boolean) | undefined {
  const rings = [...joinedFootprints(wallsOnLevel(doc, levelId)), ...outsiders.map((m) => m.outline)].filter((ring) => boxesMeet(ring, area, ON_WALL))
  return rings.length ? (p) => rings.some((ring) => offRing(p, ring) <= ON_WALL) : undefined
}

/**
 * The members a run leaves a corner along: those whose outline it lies on, `PROBE` along, in doc order. The corner's
 * radius is the largest of their Roundness (rule 22); a fill's half goes to the last, the one drawn on top (floorCuts).
 */
function runOwners(ring: readonly Vec2[], i: number, way: 1 | -1, members: readonly Member[]): Member[] {
  const p = ring[i]
  const q = ring[(i + way + ring.length) % ring.length]
  const d = len(sub(q, p))
  if (d === 0) return []
  const t = Math.min(PROBE, d / 2) / d
  const probe = { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }
  return members.filter((m) => offEdges(probe, m.outline) <= ON_EDGE)
}

/** how far a fill's reach runs back over its run into the floor it belongs to, so the share's two parts overlap */
const OVERLAP = 0.001

/**
 * What each half of the fill a corner's arc adds may take, the fill split down the corner's middle (the line from the
 * corner to the arc's middle): the half along the run in (the path's start), then the half along the run out. Each is
 * the wedge from its run to past the arc's middle, with a strip OVERLAP back over the run into the floor it runs along.
 * Cut from the rounded union, a reach gives exactly its half, joined to the rest of that floor's share.
 */
function reaches({ at, path, arc }: Pick<RoundedArc, 'at' | 'path' | 'arc'>): [Vec2[][], Vec2[][]] {
  const lengths = [0]
  for (let k = 1; k < arc.length; k++) lengths.push(lengths[k - 1] + len(sub(arc[k], arc[k - 1])))
  const middle = lengths[lengths.length - 1] / 2
  const k = Math.max(1, lengths.findIndex((l) => l >= middle))
  const f = lengths[k] > lengths[k - 1] ? (middle - lengths[k - 1]) / (lengths[k] - lengths[k - 1]) : 0
  const m = { x: arc[k - 1].x + (arc[k].x - arc[k - 1].x) * f, z: arc[k - 1].z + (arc[k].z - arc[k - 1].z) * f }
  const past = { x: at.x + 2 * (m.x - at.x), z: at.z + 2 * (m.z - at.z) }
  const c = path.indexOf(at)
  const reach = (run: Vec2[]): Vec2[][] => {
    const d = sub(run[run.length - 1], run[0])
    const l = len(d) || 1
    // Across the run, away from the fill: into the floor the run belongs to.
    let n = { x: -d.z / l, z: d.x / l }
    if (n.x * (m.x - at.x) + n.z * (m.z - at.z) > 0) n = { x: -n.x, z: -n.z }
    const strip = [...run, ...[...run].reverse().map((p) => ({ x: p.x + n.x * OVERLAP, z: p.z + n.z * OVERLAP }))]
    return [[...run, past], strip]
  }
  return [reach(path.slice(0, c + 1)), reach(path.slice(c))]
}

/** how far inside each edge inlaysOf looks for a point of a member no other member covers */
const PROBE_IN = 0.002

/** A member's outline is its twin's: the same region (a floor duplicated in place). */
function twins(a: Member, b: Member): boolean {
  const [ba, bb] = [box(a.outline), box(b.outline)]
  if (ba.some((v, i) => Math.abs(v - bb[i]) > MERGE)) return false
  return polygonClipping.xor([toGrid(a.outline)], [toGrid(b.outline)]).length === 0
}

/** Points just inside each of a ring's edges (PROBE_IN in from its middle), on the ring's own side. */
function inwardProbes(ring: readonly Vec2[]): Vec2[] {
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 2 * PROBE_IN) return []
    const [mx, mz, nx, nz] = [(a.x + b.x) / 2, (a.z + b.z) / 2, ((a.z - b.z) / length) * PROBE_IN, ((b.x - a.x) / length) * PROBE_IN]
    const p = { x: mx + nx, z: mz + nz }
    return [pointInPolygon(p, ring) ? p : { x: mx - nx, z: mz - nz }]
  })
}

/**
 * The members lying wholly inside the others (a rug in a corner). A member's twins are not counted among the others,
 * so two floors alike round as one. A member with a point just inside an edge that no other covers is passed over
 * before the clipper is asked.
 */
function inlaysOf(members: readonly Member[]): Member[] {
  return members.filter((m) => {
    const others = members.filter((o) => o !== m && !twins(o, m))
    if (!others.length) return false
    if (!inwardProbes(m.outline).every((p) => others.some((o) => offRing(p, o.outline) < 1e-6))) return false
    return polygonClipping.difference([toGrid(m.outline)], ...others.map((o): Polygon => [toGrid(o.outline)])).length === 0
  })
}

/**
 * The group's shares (rule 22): its union rounded, each corner by the larger Roundness of the floors its two runs lie
 * on; each member's share is that cut to its own outline, plus the halves of the fills at its corners where floors meet
 * that run along its edges. Null when the clipper gives up or a share would not be one plain ring: the whole group then
 * draws its outlines as they are, so no floor falls back alone and leaves a crack.
 */
function fuse(doc: HouseDoc, group: readonly Member[], all: readonly Member[]): Map<Id, Vec2[]> | null {
  const { levelId, height } = group[0].floor
  const members = snapped(group)
  try {
    const [first, ...rest] = members.map((m): Polygon => [toGrid(m.outline)])
    const union = polygonClipping.union(first, ...rest)
    const rings = union.flatMap((polygon, p) => polygon.map((ring, r) => ({ p, hole: r > 0, ring: tidy(fromGrid(ring)) })))
    const area = rings.flatMap((r) => r.ring)
    const outsiders = all.filter((m) => !group.includes(m))
    const square = squareTest(doc, levelId, area, outsiders)
    // A member wholly inside the others (an inlay) is kept covered as a wall would be: its corner stays, it never vanishes.
    const inlays = inlaysOf(members)
    const walls = height > 0 ? [] : joinedFootprints(restingWalls(doc, levelId)).filter((ring) => boxesMeet(ring, area, 0))
    const inside = [...walls, ...inlays.map((m) => m.outline)]
    const rounded: Pair[][][] = union.map(() => [])
    const fills = new Map<Id, Pair[][]>()
    for (const { p, hole, ring } of rings) {
      const owners = ring.map((_, i) => [runOwners(ring, i, -1, members), runOwners(ring, i, 1, members)] as const)
      const radius = (i: number) => Math.max(0, ...owners[i].flat().map((m) => roundnessOf(m.floor)))
      const others = rings.filter((r) => r.ring !== ring).map((r) => r.ring)
      const { ring: out, arcs } = roundCornersDetail(ring, radius, { square, inside, solidOutside: hole, others })
      rounded[p].push(toGrid(out))
      for (const arc of arcs.filter((a: RoundedArc) => a.adds)) {
        reaches(arc).forEach((pieces, side) => {
          const owner = owners[arc.index][side].at(-1)
          if (owner) fills.set(owner.floor.id, [...(fills.get(owner.floor.id) ?? []), ...pieces.map(toGrid)])
        })
      }
    }
    const whole: MultiPolygon = rounded
    const shares = new Map<Id, Vec2[]>()
    for (const m of members) {
      const territory = polygonClipping.union([toGrid(m.outline)], ...(fills.get(m.floor.id) ?? []).map((reach): Polygon => [reach]))
      const pieces = polygonClipping.intersection(territory, whole)
      const ring = pieces.length === 1 && pieces[0].length === 1 ? woundAs(tidy(fromGrid(pieces[0][0])), m.outline) : null
      if (!ring || !isSimplePolygon(ring)) {
        warnOnce('Floors with Smooth blend could not share their rounded shape; they are drawn as they are')
        return null
      }
      shares.set(m.floor.id, ring)
    }
    return shares
  } catch (error) {
    warnOnce('Floors with Smooth blend could not be fused; they are drawn as they are', error)
    return null
  }
}

interface Fused {
  /** each fused floor's share; a floor in a group that fell back maps to null */
  shares: Map<Id, Vec2[] | null>
}

interface Known {
  /** the records it was worked out from: a house changed in place while it was being written (a commit) is read again */
  from: readonly [HouseDoc['floors'], HouseDoc['walls'], HouseDoc['levels']]
  /** each level's floors with their outlines before rounding */
  levels: Map<Id, Member[]>
  /** the groups worked out so far, by member */
  groups: Map<Id, Fused | 'alone'>
}
/**
 * per house: what is worked out once. A commit changes its copy in place and then gives it fresh records (store.ts), so
 * what was read from it on the way is read again.
 */
const memo = new WeakMap<HouseDoc, Known>()
const knownIn = (doc: HouseDoc): Known => {
  let known = memo.get(doc)
  const [floors, walls, levels] = known?.from ?? []
  if (!known || floors !== doc.floors || walls !== doc.walls || levels !== doc.levels) {
    memo.set(doc, (known = { from: [doc.floors, doc.walls, doc.levels], levels: new Map(), groups: new Map() }))
  }
  return known
}
/** levelFloors, once per house */
function floorsOn(doc: HouseDoc, levelId: Id, grow: Grow): Member[] {
  const { levels } = knownIn(doc)
  let found = levels.get(levelId)
  if (!found) levels.set(levelId, (found = levelFloors(doc, levelId, grow)))
  return found
}

/** The floor's group in this house, worked out once per house for every member at once. */
function fusedIn(doc: HouseDoc, floor: FloorShape, all: () => readonly Member[]): Fused | 'alone' {
  const known = knownIn(doc).groups
  const found = known.get(floor.id)
  if (found) return found
  const members = groupOf(floor, all())
  if (members.length < 2) {
    known.set(floor.id, 'alone')
    return 'alone'
  }
  const shares = fuse(doc, members, all())
  const fused: Fused = { shares: new Map(members.map((m) => [m.floor.id, shares ? (shares.get(m.floor.id) ?? null) : null])) }
  for (const m of members) known.set(m.floor.id, fused)
  return fused
}

/**
 * A floor's outline as drawn with Smooth blend (rules 18-22): its share of its group's rounded union; alone, its own
 * outline rounded (roundFloor), square against the floors it does not fuse with. Smooth blend off: `grown` itself.
 * Rule 26: a floor being dragged (not the stored object), or one whose level's `dragged` floor moves this moment, is
 * worked out in the house as it would be (dragHouse: one per move, shared by the group); once working that out afresh
 * takes longer than BLEND_LIVE_MS on two moves in a row the drag is latched and the group draws `grown`, unrounded,
 * until it is let go (blendDrag).
 */
export function blendedOutline(doc: HouseDoc, floor: BlendAsked, grown: Vec2[], grow: Grow, dragged?: FloorShape | null): Vec2[] {
  if (!floor.smoothBlend) return grown
  const stored = floor.id !== undefined ? doc.floors[floor.id] : undefined
  if (!stored) return roundAlone(doc, floor, grown, floorsOn(doc, floor.levelId, grow))
  const moving = stored !== floor ? floor : dragged && dragged.id !== stored.id ? dragged : null
  const movingStored = moving?.id !== undefined ? doc.floors[moving.id] : undefined
  if (moving && movingStored && isLatched(movingStored)) {
    // Latched: the dragged floor and the floors of its group draw unrounded; a floor that only came near keeps its own.
    const joined = moving === floor || boxesMeet(stored.nodes, moving.nodes, TOUCH) || inStoredGroup(doc, stored.id, movingStored.id)
    return joined ? grown : blendedOutline(doc, stored, grown, grow)
  }
  const house = moving && movingStored ? dragHouse(doc, moving, movingStored) : doc
  const self = house.floors[stored.id]
  // Only working it out afresh is timed: the other floors of the group read what the first one worked out.
  const fresh = !!movingStored && !knownIn(house).groups.has(self.id)
  const started = fresh ? performance.now() : 0
  const allOf = () => floorsOn(house, self.levelId, grow)
  const fused = fusedIn(house, self, allOf)
  const out = fused === 'alone' ? roundAlone(house, self, grown, allOf().filter((m) => m.floor.id !== self.id)) : (fused.shares.get(self.id) ?? grown)
  if (fresh && movingStored) noteDragTime(movingStored, performance.now() - started)
  return out
}

/** how near a dragged floor's points (now or as stored) a blended floor's must come to follow the drag before the group is known */
const NEAR_DRAG = 0.5

/** True when the blended floor `id` may fuse with the floor `live` is dragging (rule 26): it is in its group, or near it. */
export function followsDrag(doc: HouseDoc, id: Id, live: FloorShape): boolean {
  const stored = doc.floors[id]
  if (!stored?.smoothBlend || stored.levelId !== live.levelId || id === live.id) return false
  const was = doc.floors[live.id]
  if (boxesMeet(stored.nodes, live.nodes, NEAR_DRAG) || (was && boxesMeet(stored.nodes, was.nodes, NEAR_DRAG))) return true
  return inStoredGroup(doc, id, live.id)
}

/** The stored floor `id` shares a remembered group with the floor `other` (false while that is not yet worked out). */
function inStoredGroup(doc: HouseDoc, id: Id, other: Id): boolean {
  const group = memo.get(doc)?.groups.get(id)
  return !!group && group !== 'alone' && group.shares.has(other)
}

/** A floor rounding alone: roundFloor, with a corner against any other floor on its level square (rule 21). */
function roundAlone(doc: HouseDoc, floor: BlendAsked, grown: Vec2[], others: readonly Member[]): Vec2[] {
  const near = others.filter((m) => m.floor.id !== floor.id && boxesMeet(m.outline, grown, ON_WALL)).map((m) => m.outline)
  return roundFloor(doc, floor, grown, near)
}

/**
 * What a blended floor's drawn outline reads besides its own points and the walls (flush's key covers those): every
 * floor of its level, its points, height, blend and whether it is shown. For the meshes' cache key.
 */
export function blendKey(doc: HouseDoc, levelId: Id): string {
  return JSON.stringify(
    Object.values(doc.floors)
      .filter((f) => f.levelId === levelId)
      .map((f) => [f.id, f.nodes, f.bulges ?? null, f.smooth ?? null, f.height, f.smoothBlend ?? null, f.roundness ?? null, isHidden(doc, 'floor', f)]),
  )
}
