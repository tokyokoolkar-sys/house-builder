// v42 (SPEC v42 rules R2-R5): a solid railing's body as outlines on the plan, one four-cornered outline per run, so
// it sits flush: over a wall of the level below it takes that wall's faces; by the drawn edge of what it stands on, its
// outer face is that edge; otherwise centred. Corners are mitred; an end meeting a wall of its own level stops on the
// wall's face. The meshes and the walker both draw these outlines, so they agree. Pure.
import { PARAPET_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import { levelBase, wallTop } from '../../core/levels'
import { roofTop } from '../../core/parapets'
import type { HouseDoc, Railing, Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { drawnOf, levelSlabOutlines } from '../floors/fit'
import { flatRoofOutline } from '../roofs/surface'
import { polyline } from '../walls/arc'

/** How far each side of the body lies from a run's line: `left` along the run's left normal (u.z, -u.x), `right` opposite. */
export interface BodyRun {
  left: number
  right: number
}

/** a run's points this close to a wall's line beyond half the wall lie over it (R1's reach) */
const OVER_WALL = 0.01
/** a run within this sine of a line's direction runs along it (the slab's ALONG_TURN) */
const ALONG = 0.05
/** an end this close to a wall's line beyond half the wall meets it */
const MEETS = 0.02
/** a drawn edge counts as the one a run stands by from this far inside its line to this far outside */
const EDGE_IN = 0.02
const EDGE_OUT = 0.3
/** a corner whose mitre lands further than this many body depths out ends square */
const MITRE_LIMIT = 3
/** v43 (R10): a run inside a wall of its own level keeps its sides this far inside the wall's faces */
const INSIDE = 0.001
/** under one degree of turn, runs end square at their shared point */
const SQUARE_TURN = Math.sin(Math.PI / 180)
/** v43: under ten degrees of turn, sides at different depths may join on the turn's bisector (they barely turn) */
const BARELY = Math.sin(Math.PI / 18)
/** what a railing stands by has its top this near the railing's foot, metres */
const AT_FOOT = 0.03

type Railed = Pick<Railing, 'levelId' | 'nodes'> & Partial<Pick<Railing, 'base'>>

interface Seg {
  wall: Wall
  a: Vec2
  u: Vec2
  length: number
}

const segsOf = (wall: Wall): Seg[] => {
  const points = polyline(wall)
  return points.slice(1).flatMap((b, i) => {
    const a = points[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    return length < 1e-9 ? [] : [{ wall, a, u: { x: (b.x - a.x) / length, z: (b.z - a.z) / length }, length }]
  })
}

const cross = (u: Vec2, v: Vec2) => u.x * v.z - u.z * v.x
const dot = (u: Vec2, v: Vec2) => u.x * v.x + u.z * v.z
const leftOf = (u: Vec2): Vec2 => ({ x: u.z, z: -u.x })

/** The crossing of the lines p + s·u and q + t·v, or null when they run (nearly) parallel. */
function meet(p: Vec2, u: Vec2, q: Vec2, v: Vec2): Vec2 | null {
  const den = cross(u, v)
  if (Math.abs(den) < 1e-12) return null
  const s = cross({ x: q.x - p.x, z: q.z - p.z }, v) / den
  return { x: p.x + u.x * s, z: p.z + u.z * s }
}

/** Where the railing stands, in the house: its level's floor plus its base. */
const footOf = (doc: HouseDoc, railing: Railed) => levelBase(doc, railing.levelId) + (railing.base ?? 0)
const topOf = (doc: HouseDoc, wall: Wall) => levelBase(doc, wall.levelId) + wallTop(doc, wall)

/** The walls whose tops it stands on (a slab's depth below its foot, or a flat roof's) and those standing beside it. */
function wallsAround(doc: HouseDoc, railing: Railed): { under: Seg[]; level: Seg[] } {
  const foot = footOf(doc, railing)
  const walls = Object.values(doc.walls)
  return {
    under: walls.filter((w) => topOf(doc, w) <= foot + 0.01 && topOf(doc, w) >= foot - 0.3).flatMap(segsOf),
    level: walls.filter((w) => levelBase(doc, w.levelId) <= foot + 0.01 && topOf(doc, w) > foot + 0.5).flatMap(segsOf),
  }
}

/**
 * The drawn outlines of what a railing can stand by: whatever has its top at the railing's foot, of the level's slabs, the
 * floors and platforms, and the flat roofs (a platform a metre up is not what a railing on the floor stands by).
 */
function standOutlines(doc: HouseDoc, railing: Railed): Vec2[][] {
  const foot = footOf(doc, railing)
  const atFoot = (top: number) => Math.abs(top - foot) <= AT_FOOT
  return [
    ...(atFoot(levelBase(doc, railing.levelId)) ? levelSlabOutlines(doc, railing.levelId) : []),
    ...Object.values(doc.floors).filter((f) => atFoot(levelBase(doc, f.levelId) + f.height)).map((f) => drawnOf(doc, f)),
    ...Object.values(doc.roofs).filter((r) => r.style === 'flat' && atFoot(roofTop(doc, r))).map((r) => flatRoofOutline(doc, r)),
  ].filter((ring) => ring.length >= 3)
}

/** Whether the point lies over the wall's body, its line between its faces, with `slack` beyond each (sides as they are). */
const overBody = (s: Seg, q: Vec2, slack: number): boolean => {
  const sides = wallSides(s.wall)
  // Along the wall's left normal (the cross product reads it so), positive on its left.
  const off = cross({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
  return off <= sides.left + slack && off >= -sides.right - slack
}

/** The points with any repeated one left out: a point twice in a row is no run, and leaves its neighbours to meet. */
const distinct = (nodes: readonly Vec2[]): Vec2[] =>
  nodes.filter((p, i) => i === 0 || Math.hypot(p.x - nodes[i - 1].x, p.z - nodes[i - 1].z) >= 1e-9)

/**
 * Each run's body (R2): a wall's faces under it, else its outer face on the drawn edge it stands by, else centred.
 * v43 (R10): a run inside a wall of its own level is kept inside that wall's faces.
 */
export function solidRuns(doc: HouseDoc, railing: Railed, under = wallsAround(doc, railing).under, level = wallsAround(doc, railing).level): BodyRun[] {
  const nodes = distinct(railing.nodes)
  return runsBy(doc, railing, nodes, under).map((run, i) => insideWall(run, nodes[i], nodes[i + 1], level))
}

/**
 * v43 (SPEC v43 rule R10): a run along a wall of its own level (a wall rising through the floor, say), its middle inside
 * that wall and each of its points inside it or past one of the wall's own ends on its line, has each side kept INSIDE
 * within the wall's faces, measured across from each point inside: the wall hides it, with no face in the wall's plane
 * and none standing out of it, and past the wall's end its sides go on in the wall's faces. A body R2 placed out of the
 * wall (by a drawn edge), its middle outside the wall's faces, stays where it is. A run slantwise into a wall is an
 * end's, which R8 stops at the far face. Any other run as it is.
 */
function insideWall(run: BodyRun, a: Vec2, b: Vec2, level: readonly Seg[]): BodyRun {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  if (length < 1e-9) return run
  const n = leftOf({ x: (b.x - a.x) / length, z: (b.z - a.z) / length })
  const points = [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, b]
  // The body's middle across the run, from its line.
  const middle = (run.left - run.right) / 2
  for (const wall of new Set(level.map((s) => s.wall))) {
    const sides = wallSides(wall)
    const segs = level.filter((s) => s.wall === wall)
    const halfWall = Math.max(sides.left, sides.right)
    const along = (s: Seg) => Math.abs(cross(n, leftOf(s.u))) <= ALONG
    const within = (s: Seg, p: Vec2) => overBody(s, p, 0)
    const t = (s: Seg, p: Vec2) => dot({ x: p.x - s.a.x, z: p.z - s.a.z }, s.u)
    // Each point's room to either side along the run's left normal, against the piece it lies in; 'past' beyond one of the
    // wall's own ends on its line (nothing there to hide it, nothing to measure); null when neither.
    const room = points.map((p, k): BodyRun | 'past' | null => {
      // Of the wall's pieces it lies in, the one most along the run (a point a curve's two pieces share lies in both).
      // Where two pieces join, a point a little past either's end still lies in the wall; past the wall's own ends, a
      // point within a centimetre of the end (one drawn on it).
      let s: Seg | null = null
      for (const [i, seg] of segs.entries()) {
        const [from, to] = [i === 0 ? -OVER_WALL : -halfWall, i === segs.length - 1 ? seg.length + OVER_WALL : seg.length + halfWall]
        if (t(seg, p) < from || t(seg, p) > to || !within(seg, p)) continue
        if (!s || Math.abs(cross(n, leftOf(seg.u))) < Math.abs(cross(n, leftOf(s.u)))) s = seg
      }
      if (!s) {
        // The middle lies in the wall; an end may run on past the wall's first or last end, along it, between its faces' lines.
        const [first, last] = [segs[0], segs[segs.length - 1]]
        if (k !== 1 && along(first) && t(first, p) < 0 && within(first, p)) return 'past'
        if (k !== 1 && along(last) && t(last, p) > last.length && within(last, p)) return 'past'
        return null
      }
      if (!along(s)) return null
      const off = cross({ x: p.x - s.a.x, z: p.z - s.a.z }, s.u)
      const lean = dot(n, leftOf(s.u))
      if (Math.abs(lean) < 1e-9) return { left: Infinity, right: Infinity }
      const [ahead, behind] = lean > 0 ? [sides.left - off, sides.right + off] : [sides.right + off, sides.left - off]
      return { left: ahead / Math.abs(lean), right: behind / Math.abs(lean) }
    })
    if (room.some((r) => r === null)) continue
    const inside = room.filter((r): r is BodyRun => r !== 'past')
    const left = Math.min(...inside.map((r) => r.left)) - INSIDE
    const right = Math.min(...inside.map((r) => r.right)) - INSIDE
    if (middle >= left || middle <= -right) continue
    return { left: Math.min(run.left, left), right: Math.min(run.right, right) }
  }
  return run
}

/** R2's body of each run, as v42 placed it (R9 measured across). */
function runsBy(doc: HouseDoc, railing: Railed, nodes: readonly Vec2[], under: readonly Seg[]): BodyRun[] {
  let outlines: Vec2[][] | null = null
  return nodes.slice(1).map((b, i) => {
    const a = nodes[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const centred = { left: PARAPET_THICKNESS / 2, right: PARAPET_THICKNESS / 2 }
    if (length < 1e-9) return centred
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    const n = leftOf(u)
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    // Over a wall: both points over its body (and a centimetre past either face), along it, overlapping it.
    const seg = under.find((s) => {
      const t = (q: Vec2) => dot({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
      const overlap = Math.min(s.length, Math.max(t(a), t(b))) - Math.max(0, Math.min(t(a), t(b)))
      return overBody(s, a, OVER_WALL) && overBody(s, b, OVER_WALL) && Math.abs(cross(u, s.u)) <= ALONG && overlap > Math.min(0.05, length / 2)
    })
    if (seg) {
      const sides = wallSides(seg.wall)
      // The wall's line, measured from the run's middle along the run's left normal: to the point of the line straight
      // across from the middle (v43: not to the wall's start, which a run a degree off the line would put centimetres out).
      const along = dot({ x: mid.x - seg.a.x, z: mid.z - seg.a.z }, seg.u)
      const line = dot({ x: seg.a.x + seg.u.x * along - mid.x, z: seg.a.z + seg.u.z * along - mid.z }, n)
      const same = dot(u, seg.u) > 0
      // The wall's left face lies along its own left normal: the run's when they run the same way.
      const [towardsLeft, towardsRight] = same ? [sides.left, sides.right] : [sides.right, sides.left]
      return { left: line + towardsLeft, right: towardsRight - line }
    }
    // By an edge: the drawn edge along it, just outside or on its line, overlapping it most; its outside away from the part.
    outlines ??= standOutlines(doc, railing)
    let best: { out: number; sign: number; overlap: number } | null = null
    for (const ring of outlines) {
      const positive = signedArea(ring) > 0
      for (let k = 0; k < ring.length; k++) {
        const [p, q] = [ring[k], ring[(k + 1) % ring.length]]
        const edge = Math.hypot(q.x - p.x, q.z - p.z)
        if (edge < 1e-9) continue
        const e = { x: (q.x - p.x) / edge, z: (q.z - p.z) / edge }
        if (Math.abs(cross(u, e)) > ALONG) continue
        // Outward from the ring: (e.z, -e.x) when its shoelace area is positive (the square (0,0) (4,0) (4,3) (0,3) is).
        const outward = positive ? { x: e.z, z: -e.x } : { x: -e.z, z: e.x }
        const out = dot({ x: p.x - mid.x, z: p.z - mid.z }, outward)
        if (out < -EDGE_IN || out > EDGE_OUT) continue
        const t = (r: Vec2) => dot({ x: r.x - a.x, z: r.z - a.z }, u)
        const overlap = Math.min(length, Math.max(t(p), t(q))) - Math.max(0, Math.min(t(p), t(q)))
        if (overlap < length / 2) continue
        // Most overlap wins; at one overlap the outermost edge (what stands out furthest is what shows).
        if (!best || overlap > best.overlap + 1e-9 || (Math.abs(overlap - best.overlap) <= 1e-9 && out > best.out)) {
          best = { out, sign: Math.sign(dot(outward, n)) || 1, overlap }
        }
      }
    }
    if (best) return best.sign > 0 ? { left: best.out, right: PARAPET_THICKNESS - best.out } : { left: PARAPET_THICKNESS - best.out, right: best.out }
    return centred
  })
}

/**
 * The body as one outline per run, [a left, b left, b right, a right] (R3, R4): sides mitred where runs meet, an end
 * on the near face of a wall of its own level that it meets, any other end square. Runs of no length give none.
 */
export function solidOutlines(doc: HouseDoc, railing: Railed): Vec2[][] {
  const nodes = distinct(railing.nodes)
  const { under, level } = wallsAround(doc, railing)
  // The runs as R2 placed them (on a wall below's faces, flush with a drawn edge, else centred), then R10 inside walls.
  const placed = runsBy(doc, railing, nodes, under)
  const runs = placed.map((run, i) => insideWall(run, nodes[i], nodes[i + 1], level))
  const lengths = nodes.slice(1).map((b, i) => Math.hypot(b.x - nodes[i].x, b.z - nodes[i].z))
  const dirs = nodes.slice(1).map((b, i) => (lengths[i] < 1e-9 ? null : { x: (b.x - nodes[i].x) / lengths[i], z: (b.z - nodes[i].z) / lengths[i] }))
  /** A side's line of run i: a point on it and its direction. */
  const sideLine = (i: number, side: 1 | -1): [Vec2, Vec2] => {
    const u = dirs[i]!
    const n = leftOf(u)
    const off = side === 1 ? runs[i].left : -runs[i].right
    return [{ x: nodes[i].x + n.x * off, z: nodes[i].z + n.z * off }, u]
  }
  const square = (i: number, at: Vec2, side: 1 | -1): Vec2 => {
    const n = leftOf(dirs[i]!)
    const off = side === 1 ? runs[i].left : -runs[i].right
    return { x: at.x + n.x * off, z: at.z + n.z * off }
  }
  const depth = (i: number) => runs[i].left + runs[i].right
  /** whether R10 moved this side of run k (into a wall of its level) */
  const walled = (k: number, side: 1 | -1) => (side === 1 ? runs[k].left !== placed[k].left : runs[k].right !== placed[k].right)
  // A railing whose last point is its first closes on itself: its first and last runs meet there, mitred.
  const closed = nodes.length > 3 && Math.hypot(nodes[0].x - nodes.at(-1)!.x, nodes[0].z - nodes.at(-1)!.z) < 1e-9
  /** Sides at points where the runs on either side meet on the turn's bisector whatever their turn (a run would fold). */
  const bisected = new Set<string>()
  /** a side at a point, as `bisected` keys it: a closed railing's last point is its first */
  const keyOf = (j: number, side: 1 | -1) => `${closed && j === nodes.length - 1 ? 0 : j}:${side}`
  /** the run sharing point j with run i, if any */
  const besideAt = (i: number, j: number): number | null => {
    let other = j === i ? i - 1 : i + 1
    if (closed && other < 0) other = dirs.length - 1
    if (closed && other >= dirs.length) other = 0
    return other >= 0 && other < dirs.length && dirs[other] ? other : null
  }
  /** Where side `side` of run i ends at node j (its start j = i, its end j = i + 1). */
  const corner = (i: number, j: number, side: 1 | -1): Vec2 => {
    const node = nodes[j]
    let other = j === i ? i - 1 : i + 1
    if (closed && other < 0) other = dirs.length - 1
    if (closed && other >= dirs.length) other = 0
    if (other >= 0 && other < dirs.length && dirs[other]) {
      // A shared point: mitred, unless the runs barely turn or the mitre would land too far out.
      if (Math.abs(cross(dirs[i]!, dirs[other]!)) < SQUARE_TURN) return square(i, node, side)
      const [p, u] = sideLine(i, side)
      const [q, v] = sideLine(other, side)
      const hit = meet(p, u, q, v)
      const limit = MITRE_LIMIT * Math.max(depth(i), depth(other))
      const offset = (k: number) => (side === 1 ? runs[k].left : -runs[k].right)
      /** Both runs' side at the point: on the turn's bisector, at the depths' mean (where equal depths would meet). */
      const bisector = (): Vec2 | null => {
        // A side R10 keeps inside a wall keeps its line where it joins a side that is not: the other meets it there.
        const [walledI, walledO] = [walled(i, side), walled(other, side)]
        if (walledI !== walledO && dot(dirs[i]!, dirs[other]!) > 0) return square(walledI ? i : other, node, side)
        const [ni, no] = [leftOf(dirs[i]!), leftOf(dirs[other]!)]
        const sum = Math.hypot(ni.x + no.x, ni.z + no.z)
        const reach = (offset(i) + offset(other)) / 2 / Math.max(sum / 2, 1e-9)
        return sum > 1e-9 && Math.abs(reach) <= limit ? { x: node.x + ((ni.x + no.x) / sum) * reach, z: node.z + ((ni.z + no.z) / sum) * reach } : null
      }
      if (bisected.has(keyOf(j, side))) {
        const joined = bisector()
        if (joined) return joined
      }
      // v43: sides at different depths meet far down the runs when they barely turn; past half of either run (into it) they
      // join on the bisector instead. A real turn keeps its mitre.
      // (A half-turn back is no gentle bend: the runs must point the same way.)
      if (hit && Math.abs(offset(i) - offset(other)) > 1e-9 && Math.abs(cross(dirs[i]!, dirs[other]!)) < BARELY && dot(dirs[i]!, dirs[other]!) > 0) {
        // The run coming into the point and the one going on from it.
        const [into, on] = j === i ? [other, i] : [i, other]
        const back = -dot({ x: hit.x - node.x, z: hit.z - node.z }, dirs[into]!)
        const ahead = dot({ x: hit.x - node.x, z: hit.z - node.z }, dirs[on]!)
        if (back > lengths[into] / 2 || ahead > lengths[on] / 2 || Math.hypot(hit.x - node.x, hit.z - node.z) > limit) {
          const joined = bisector()
          if (joined) return joined
        }
      }
      if (!hit || Math.hypot(hit.x - node.x, hit.z - node.z) > limit) return square(i, node, side)
      return hit
    }
    // An end: on the near face of a wall of its own level that it meets, else square.
    const out = j === i ? { x: -dirs[i]!.x, z: -dirs[i]!.z } : dirs[i]!
    for (const seg of level) {
      const sides = wallSides(seg.wall)
      const t = dot({ x: node.x - seg.a.x, z: node.z - seg.a.z }, seg.u)
      const halfWall = Math.max(sides.left, sides.right)
      if (!overBody(seg, node, MEETS) || t < -halfWall || t > seg.length + halfWall) continue
      if (Math.abs(cross(out, seg.u)) <= ALONG) continue
      // The face on the railing's side: the railing comes from -out.
      const facing = cross(out, seg.u) > 0 ? -sides.right : sides.left
      const n = leftOf(seg.u)
      const facePoint = { x: seg.a.x + n.x * facing, z: seg.a.z + n.z * facing }
      const [p, u] = sideLine(i, side)
      const hit = meet(p, u, facePoint, seg.u)
      if (!hit) continue
      // Met at a shallow angle the face lies far along the side: as a mitre, no further than MITRE_LIMIT depths from the
      // square end, and never back past the run's other point or the side's other corner (the side would fold over
      // itself; v43: the corner too, so a run whose side crosses the face just after a turn keeps that turn's corner).
      const at = square(i, node, side)
      const k = j === i ? i + 1 : i
      const shared = j === i ? k < dirs.length : k > 0
      const other = shared ? corner(i, k, side) : square(i, nodes[k], side)
      const behind = [nodes[k], other].some((p) => {
        const along = dot({ x: hit.x - p.x, z: hit.z - p.z }, dirs[i]!)
        return j === i ? along > 0 : along < 0
      })
      if (Math.hypot(hit.x - at.x, hit.z - at.z) > MITRE_LIMIT * depth(i) || behind) continue
      return hit
    }
    return square(i, node, side)
  }
  /** the sides of an outline running backwards along its run */
  const backwards = (outline: Vec2[], u: Vec2): (1 | -1)[] =>
    ([[1, 0, 1], [-1, 3, 2]] as const).flatMap(([side, p, q]) => (dot({ x: outline[q].x - outline[p].x, z: outline[q].z - outline[p].z }, u) < -1e-9 ? [side] : []))
  const forward = (outline: Vec2[], u: Vec2) => backwards(outline, u).length === 0
  const quad = (i: number) => [corner(i, i, 1), corner(i, i + 1, 1), corner(i, i + 1, -1), corner(i, i, -1)]
  const centred = (k: number, side: 1 | -1) => Math.abs((side === 1 ? placed[k].left : placed[k].right) - PARAPET_THICKNESS / 2) < 1e-9
  // A run shorter than its neighbours' mitres reach turns inside out (a side running backwards). Where that side's
  // points are shared with a neighbour and neither run's side there was placed by R2 (on a face or an edge), both runs
  // meet on the bisector, so the two stay joined; kept only if the run comes right and no neighbour turns inside out.
  // A run still inside out ends square, alone.
  const before = dirs.map((u, i) => !u || forward(quad(i), u))
  dirs.forEach((u, i) => {
    if (!u) return
    const added: string[] = []
    for (const side of backwards(quad(i), u)) {
      for (const j of [i, i + 1]) {
        const other = besideAt(i, j)
        const key = keyOf(j, side)
        if (other === null || !centred(i, side) || !centred(other, side) || bisected.has(key)) continue
        bisected.add(key)
        added.push(key)
      }
    }
    if (!added.length) return
    const near = [i, besideAt(i, i), besideAt(i, i + 1)].filter((k): k is number => k !== null)
    if (!forward(quad(i), u) || near.some((k) => before[k] && !forward(quad(k), dirs[k]!))) for (const key of added) bisected.delete(key)
  })
  const outlines = dirs.flatMap((u, i) => {
    if (!u) return []
    const outline = quad(i)
    if (forward(outline, u)) return [outline]
    const [a, b] = [nodes[i], nodes[i + 1]]
    return [[square(i, a, 1), square(i, b, 1), square(i, b, -1), square(i, a, -1)]]
  })
  if (!closed && outlines.length === dirs.length) {
    intoFarFace(outlines, nodes, level, 'start')
    intoFarFace(outlines, nodes, level, 'end')
  }
  return outlines
}

/** A convex piece of the plan: the points p with dot(p, n) <= c for each of its half-planes. */
type Region = { n: Vec2; c: number }[]

/** One wall an end meets, with the face it stops at: `far` 1 for its left face, -1 for its right. */
interface Faced {
  segs: readonly Seg[]
  far: 1 | -1
  /** how many runs, from the end, lie between the end and the first point clear of the wall */
  runs: number
}

const unit = (v: Vec2): Vec2 => {
  const length = Math.hypot(v.x, v.z) || 1
  return { x: v.x / length, z: v.z / length }
}

/**
 * v43 (SPEC v43 rule R8): an end that runs into a wall of its own level too slantwise to stop on the near face (a curve's
 * end, say) stops at the far face instead: each side of the body, walked from the first point clear of the wall to the
 * end, stops where it first comes within INSIDE of that face beside the wall, and every corner beyond moves there, for
 * every run it belongs to, so runs stay joined. Past the wall's own free ends nothing is past it; at a corner of two walls
 * the end stops so for each, the corner's outside shared between them. Changes `outlines` in place.
 */
function intoFarFace(outlines: Vec2[][], nodes: readonly Vec2[], level: readonly Seg[], end: 'start' | 'end'): void {
  const inward = end === 'start' ? nodes : [...nodes].reverse()
  const node = inward[0]
  const met = new Set(
    level
      .filter((s) => {
        const t = dot({ x: node.x - s.a.x, z: node.z - s.a.z }, s.u)
        // Past the wall's end as far as across it: an end in the corner of two walls meets both.
        const reach = Math.max(wallSides(s.wall).left, wallSides(s.wall).right) + MEETS
        return overBody(s, node, MEETS) && t >= -reach && t <= s.length + reach
      })
      .map((s) => s.wall),
  )
  const faced = [...met].flatMap((wall) => {
    const segs = level.filter((s) => s.wall === wall)
    const found = farFace(segs, inward, level)
    return found ? [{ segs, ...found }] : []
  })
  for (const wall of faced) {
    const before = outlines.map((outline) => outline.map((p) => ({ ...p })))
    stopAtFarFace(outlines, end, wall, faced)
    // A cut that would leave a corner far from its run, or turn a run inside out, is no stop at a face: undone.
    const sound = outlines.every((outline, i) => {
      const moved = outline.filter((p, k) => p.x !== before[i][k].x || p.z !== before[i][k].z)
      if (!moved.length) return true
      const far = moved.some((p) => fromSegment(p, nodes[i], nodes[i + 1]) > MITRE_LIMIT * PARAPET_THICKNESS)
      return !far && signedArea(outline) * signedArea(before[i]) > 0
    })
    if (!sound) before.forEach((outline, i) => outline.forEach((p, k) => (outlines[i][k] = p)))
  }
}

/** How far p lies from the segment a-b. */
function fromSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** Whether q lies beside piece k of a wall: between its ends, a joint between two pieces split on their bisector. */
function besidePiece(segs: readonly Seg[], k: number, q: Vec2): boolean {
  const s = segs[k]
  const startNormal = k > 0 ? unit({ x: segs[k - 1].u.x + s.u.x, z: segs[k - 1].u.z + s.u.z }) : s.u
  const endNormal = k < segs.length - 1 ? unit({ x: s.u.x + segs[k + 1].u.x, z: s.u.z + segs[k + 1].u.z }) : s.u
  const b = { x: s.a.x + s.u.x * s.length, z: s.a.z + s.u.z * s.length }
  return dot({ x: q.x - s.a.x, z: q.z - s.a.z }, startNormal) >= -1e-9 && dot({ x: q.x - b.x, z: q.z - b.z }, endNormal) <= 1e-9
}

/**
 * The face an end stops at, of a wall it meets: the one away from the side the railing comes from, where its first point
 * clear of the walls lies (outside every wall of the level, its ends by half a wall: a point in the corner of two walls,
 * or a centimetre past a wall's end, is in the walls). Wholly inside the walls, none; come from past the wall's end
 * along its line, none (it has no far side); come from past its end slantwise, the face away from the end where the end
 * lies outside the wall's faces, else the face it heads for.
 */
function farFace(segs: readonly Seg[], inward: readonly Vec2[], level: readonly Seg[]): Omit<Faced, 'segs'> | null {
  const sides = wallSides(segs[0].wall)
  /** Where q lies across the wall (off its line, positive on its left) by the piece it lies beside, else the nearest. */
  const place = (q: Vec2): { off: number; beside: boolean; s: Seg } => {
    let best: { off: number; beside: boolean; s: Seg; d: number } | null = null
    for (const [k, s] of segs.entries()) {
      const t = dot({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
      const off = cross({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
      const beside = besidePiece(segs, k, q)
      const d = beside ? Math.abs(off) : Math.hypot(Math.max(-t, t - s.length, 0), off)
      if (!best || (beside && !best.beside) || (beside === best.beside && d < best.d)) best = { off, beside, s, d }
    }
    return best!
  }
  // In a wall: between its faces beside one of its pieces (a curve's joints split on their bisectors), or past one of the
  // wall's own two ends by up to half the wall.
  const inWall = (wall: Wall, q: Vec2) => {
    const pieces = level.filter((s) => s.wall === wall)
    const halfWall = Math.max(wallSides(wall).left, wallSides(wall).right)
    return pieces.some((s, k) => {
      if (!overBody(s, q, 0)) return false
      if (besidePiece(pieces, k, q)) return true
      const t = dot({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
      return (k === 0 && t < 0 && t >= -halfWall) || (k === pieces.length - 1 && t > s.length && t <= s.length + halfWall)
    })
  }
  const others = [...new Set(level.map((s) => s.wall))].filter((wall) => wall !== segs[0].wall)
  /** Clear of this wall: outside it, and in no other wall unless beside this one off its faces (it shows the side). */
  const clear = (q: Vec2) => {
    if (inWall(segs[0].wall, q)) return false
    if (!others.some((wall) => inWall(wall, q))) return true
    const p = place(q)
    return p.beside && (p.off > sides.left || p.off < -sides.right)
  }
  const index = inward.findIndex((q, i) => i > 0 && clear(q))
  if (index < 0) return null
  const from = place(inward[index])
  if (from.beside || from.off > sides.left || from.off < -sides.right) return { far: from.off > 0 ? -1 : 1, runs: index }
  // From past the wall's end, between its faces' lines: an end outside the faces has the other face far; along the
  // wall, no far side; slantwise, the face it heads for.
  const end = place(inward[0])
  if (end.off > sides.left || end.off < -sides.right) return { far: end.off > 0 ? -1 : 1, runs: index }
  const length = Math.hypot(inward[0].x - inward[1].x, inward[0].z - inward[1].z)
  if (length < 1e-9) return null
  const heading = { x: (inward[0].x - inward[1].x) / length, z: (inward[0].z - inward[1].z) / length }
  if (Math.abs(cross(heading, from.s.u)) <= ALONG) return null
  return { far: dot(heading, leftOf(from.s.u)) > 0 ? 1 : -1, runs: index }
}

/**
 * The plan past a wall's far face (within `margin` of it) beside the wall, as convex regions, one per piece: a joint
 * between two pieces split on their bisector, a free end square across, an end joined to another wall the end meets
 * split with that wall's on the bisector of their two faces (the corner's outside shared between them).
 */
function pastRegions(wall: Faced, faced: readonly Faced[], margin: number): Region[] {
  const { segs, far } = wall
  const sides = wallSides(segs[0].wall)
  const face = far === 1 ? sides.left : -sides.right
  /** The far face's line of piece s: a point on it, the way along it. */
  const faceLine = (s: Seg, of: Faced): [Vec2, Vec2] => {
    const n = leftOf(s.u)
    const side = of.far === 1 ? wallSides(s.wall).left : -wallSides(s.wall).right
    return [{ x: s.a.x + n.x * side, z: s.a.z + n.z * side }, s.u]
  }
  const endOf = (s: Seg): Vec2 => ({ x: s.a.x + s.u.x * s.length, z: s.a.z + s.u.z * s.length })
  /** The half-plane bounding this wall's end at `point` (the wall running away from it along `away`). */
  const endBound = (point: Vec2, away: Vec2, piece: Seg): { n: Vec2; c: number } => {
    for (const other of faced) {
      if (other === wall) continue
      const [first, last] = [other.segs[0], other.segs[other.segs.length - 1]]
      const reach = Math.max(sides.left, sides.right, wallSides(first.wall).left, wallSides(first.wall).right) + MEETS
      const joint = [
        { at: first.a, piece: first, away: first.u },
        { at: endOf(last), piece: last, away: { x: -last.u.x, z: -last.u.z } },
      ].find((j) => Math.hypot(j.at.x - point.x, j.at.z - point.z) <= reach)
      if (!joint) continue
      const split = { x: away.x - joint.away.x, z: away.z - joint.away.z }
      if (Math.hypot(split.x, split.z) < 1e-9) continue
      const [p, u] = faceLine(piece, wall)
      const [q, v] = faceLine(joint.piece, other)
      const corner = meet(p, u, q, v) ?? point
      // This wall's share: dot(x - corner, split) >= 0.
      return { n: { x: -split.x, z: -split.z }, c: -dot(corner, split) }
    }
    return { n: { x: -away.x, z: -away.z }, c: -dot(point, away) }
  }
  return segs.map((s, k) => {
    const n = leftOf(s.u)
    // Past the face: far on the left, dot(p, n) >= line + face - margin; on the right, <= line + face + margin.
    const line = dot(s.a, n)
    const pastFace = far === 1 ? { n: { x: -n.x, z: -n.z }, c: -(line + face - margin) } : { n, c: line + face + margin }
    const start =
      k > 0
        ? (() => {
            const m = unit({ x: segs[k - 1].u.x + s.u.x, z: segs[k - 1].u.z + s.u.z })
            return { n: { x: -m.x, z: -m.z }, c: -dot(s.a, m) }
          })()
        : endBound(s.a, s.u, s)
    const b = endOf(s)
    const finish =
      k < segs.length - 1
        ? (() => {
            const m = unit({ x: s.u.x + segs[k + 1].u.x, z: s.u.z + segs[k + 1].u.z })
            return { n: m, c: dot(b, m) }
          })()
        : endBound(b, { x: -s.u.x, z: -s.u.z }, s)
    return [pastFace, start, finish]
  })
}

/**
 * Where segment p→q runs inside the region: the parameters it enters and leaves at, the half-plane it enters by (-1: p
 * lies in it) and the one it leaves by (-1: q lies in it); null when it only touches it.
 */
function through(p: Vec2, q: Vec2, region: Region): { from: number; to: number; by: number; out: number } | null {
  const d = { x: q.x - p.x, z: q.z - p.z }
  let [from, to, by, out] = [0, 1, -1, -1]
  for (const [k, { n, c }] of region.entries()) {
    // A point on the region's edge is outside it (a side R10 kept INSIDE of a face runs along R8's line, not into it).
    const start = dot(p, n) - c + 1e-9
    const step = dot(d, n)
    if (Math.abs(step) < 1e-15) {
      if (start > 0) return null
      continue
    }
    const s = -start / step
    if (step < 0 && s > from) [from, by] = [s, k]
    if (step > 0 && s < to) [to, out] = [s, k]
  }
  return (to - from) * Math.hypot(d.x, d.z) > 1e-7 ? { from, to, by, out } : null
}

/** R8 for one wall: each side stopped where it goes past the far face for good, then the end's own edge kept off the face. */
function stopAtFarFace(outlines: Vec2[][], end: 'start' | 'end', wall: Faced, faced: readonly Faced[]): void {
  const last = outlines.length - 1
  const regions = pastRegions(wall, faced, INSIDE)
  /** A side's corners from the first point clear of the wall to the end, as [outline, corner] pairs. */
  const sideOf = ([first, second]: readonly [number, number]): [number, number][] => {
    const walk: [number, number][] = []
    if (end === 'end') for (let i = last; i > last - wall.runs; i--) walk.push([i, second], [i, first])
    else for (let i = 0; i < wall.runs; i++) walk.push([i, first], [i, second])
    return walk.reverse()
  }
  const sides = ([[0, 1], [3, 2]] as const).map(sideOf)
  const at = (on: Vec2[][], [i, k]: readonly [number, number]) => on[i][k]
  /** The side's corners from piece j's end on moved onto `to`. */
  const cutAt = (side: readonly [number, number][], j: number, to: Vec2, on: Vec2[][]) => {
    for (const [i, k] of side.slice(j + 1)) on[i][k] = { ...to }
  }
  /**
   * A stretch of the side past the face that runs on to the end, or leaves beside the wall past its end (or past a corner
   * into another wall's share), is cut where it starts: the line it came in by is returned (null when it starts inside).
   * One that turns back into the wall through the face is a body running in the wall (R10's), left as it is.
   */
  const stop = (side: readonly [number, number][]): { n: Vec2; c: number } | null => {
    let open: { j: number; point: Vec2; by: { n: Vec2; c: number } | null } | null = null
    for (let j = 0; j + 1 < side.length; j++) {
      const [p, q] = [at(outlines, side[j]), at(outlines, side[j + 1])]
      const length = Math.hypot(q.x - p.x, q.z - p.z)
      // A corner two runs share is listed for each: no piece between them.
      if (length < 1e-12) continue
      // Each region's stretch of this piece, in order, those that meet (a curve's pieces share their bisectors) merged.
      const stretches = regions
        .flatMap((region) => {
          const hit = through(p, q, region)
          return hit ? [{ ...hit, region }] : []
        })
        .sort((x, y) => x.from - y.from)
      const merged: { from: number; to: number; by: { n: Vec2; c: number } | null; leaves: 'on' | 'face' | 'side' }[] = []
      for (const { from, to, by, out, region } of stretches) {
        const leaves = out < 0 ? 'on' : out === 0 ? 'face' : 'side'
        const prior = merged.at(-1)
        if (prior && (from - prior.to) * length <= 1e-6) {
          if (to > prior.to) Object.assign(prior, { to, leaves })
        } else merged.push({ from, to, by: by >= 0 ? region[by] : null, leaves })
      }
      for (const stretch of merged) {
        if (!(open && stretch.from * length <= 1e-6)) {
          open = { j, point: { x: p.x + (q.x - p.x) * stretch.from, z: p.z + (q.z - p.z) * stretch.from }, by: stretch.by }
        }
        if (stretch.leaves === 'face') open = null
        else if (stretch.leaves === 'side' || j + 2 === side.length) {
          cutAt(side, open.j, open.point, outlines)
          return open.by
        }
      }
      if (open && !merged.some((stretch) => stretch.leaves === 'on')) open = null
    }
    return null
  }
  const entries = sides.map(stop)
  // The end's own edge, between the two sides' last corners, may still cross the face (where the face ends at the wall's
  // end, say): then both sides are cut on one line, the one a side came in by, else one bounding the region the edge
  // crosses, whichever keeps the most of the body.
  const atFace = pastRegions(wall, faced, 0)
  const edge = (on: Vec2[][]) => (end === 'end' ? [on[last][1], on[last][2]] : [on[0][0], on[0][3]])
  const crossed = (on: Vec2[][]) => atFace.filter((region) => through(edge(on)[0], edge(on)[1], region))
  const crossing = crossed(outlines)
  if (!crossing.length) return
  const lines = [...entries.filter((h) => h !== null), ...crossing.flat()]
  const kept = (on: Vec2[][]) =>
    sides.reduce((sum, side) => sum + side.slice(1).reduce((length, ref, j) => length + Math.hypot(at(on, ref).x - at(on, side[j]).x, at(on, ref).z - at(on, side[j]).z), 0), 0)
  let best: { on: Vec2[][]; kept: number } | null = null
  for (const line of lines) {
    const on = outlines.map((outline) => outline.map((p) => ({ ...p })))
    for (const side of sides) {
      // Each side at its first crossing into the line's side; one that starts there is not cut by it.
      if (dot(at(on, side[0]), line.n) - line.c <= 0) continue
      for (let j = 0; j + 1 < side.length; j++) {
        const hit = through(at(on, side[j]), at(on, side[j + 1]), [line])
        if (!hit) continue
        const [p, q] = [at(on, side[j]), at(on, side[j + 1])]
        cutAt(side, j, { x: p.x + (q.x - p.x) * hit.from, z: p.z + (q.z - p.z) * hit.from }, on)
        break
      }
    }
    if (crossed(on).length) continue
    if (!best || kept(on) > best.kept) best = { on, kept: kept(on) }
  }
  if (best) best.on.forEach((outline, i) => outline.forEach((p, k) => (outlines[i][k] = p)))
}
