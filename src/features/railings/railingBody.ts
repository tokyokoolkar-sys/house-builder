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
 * v43 (SPEC v43 rule R10): a run along a wall of its own level (a wall rising through the floor, say), its points and
 * middle all inside that wall, has each side kept INSIDE within the wall's faces, measured across from each of those three
 * points: the wall hides it, with no face in the wall's plane and none standing out of it. A run slantwise into a wall is
 * an end's, which R8 stops at the far face. Any other run as it is.
 */
function insideWall(run: BodyRun, a: Vec2, b: Vec2, level: readonly Seg[]): BodyRun {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  if (length < 1e-9) return run
  const n = leftOf({ x: (b.x - a.x) / length, z: (b.z - a.z) / length })
  const points = [a, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, b]
  for (const wall of new Set(level.map((s) => s.wall))) {
    const sides = wallSides(wall)
    const segs = level.filter((s) => s.wall === wall)
    // Each point's room to either side along the run's left normal, against the chord it lies over; null when outside.
    const room = points.map((p) => {
      // Of the wall's pieces it lies over, the one most along the run (a point a curve's two pieces share lies over both).
      // Where two pieces join, a point a little past either's end still lies in the wall; past the wall's own ends, not.
      // (A point drawn on the wall's end lies within a centimetre of it.)
      const halfWall = Math.max(sides.left, sides.right)
      let s: Seg | null = null
      for (const [k, seg] of segs.entries()) {
        const t = dot({ x: p.x - seg.a.x, z: p.z - seg.a.z }, seg.u)
        const [from, to] = [k === 0 ? -OVER_WALL : -halfWall, k === segs.length - 1 ? seg.length + OVER_WALL : seg.length + halfWall]
        if (t < from || t > to || !overBody(seg, p, 0)) continue
        if (!s || Math.abs(cross(n, leftOf(seg.u))) < Math.abs(cross(n, leftOf(s.u)))) s = seg
      }
      if (!s || Math.abs(cross(n, leftOf(s.u))) > ALONG) return null
      const off = cross({ x: p.x - s.a.x, z: p.z - s.a.z }, s.u)
      const lean = dot(n, leftOf(s.u))
      if (Math.abs(lean) < 1e-9) return { left: Infinity, right: Infinity }
      const [ahead, behind] = lean > 0 ? [sides.left - off, sides.right + off] : [sides.right + off, sides.left - off]
      return { left: ahead / Math.abs(lean), right: behind / Math.abs(lean) }
    })
    if (room.some((r) => r === null)) continue
    const left = Math.min(...room.map((r) => r!.left)) - INSIDE
    const right = Math.min(...room.map((r) => r!.right)) - INSIDE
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
  const runs = solidRuns(doc, railing, under, level)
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
  // A railing whose last point is its first closes on itself: its first and last runs meet there, mitred.
  const closed = nodes.length > 3 && Math.hypot(nodes[0].x - nodes.at(-1)!.x, nodes[0].z - nodes.at(-1)!.z) < 1e-9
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
      // v43: sides at different depths meet far down the runs when they barely turn; past half of either run they join on
      // the turn's bisector instead, at the depths' mean (where equal depths would meet).
      const offset = (k: number) => (side === 1 ? runs[k].left : -runs[k].right)
      if (hit && Math.abs(offset(i) - offset(other)) > 1e-9) {
        const back = Math.abs(dot({ x: hit.x - node.x, z: hit.z - node.z }, dirs[i]!))
        const ahead = Math.abs(dot({ x: hit.x - node.x, z: hit.z - node.z }, dirs[other]!))
        if (back > lengths[i] / 2 || ahead > lengths[other] / 2 || Math.hypot(hit.x - node.x, hit.z - node.z) > limit) {
          const [ni, no] = [leftOf(dirs[i]!), leftOf(dirs[other]!)]
          const sum = Math.hypot(ni.x + no.x, ni.z + no.z)
          const cosHalf = sum / 2
          const reach = (offset(i) + offset(other)) / 2 / Math.max(cosHalf, 1e-9)
          if (sum > 1e-9 && Math.abs(reach) <= limit) return { x: node.x + ((ni.x + no.x) / sum) * reach, z: node.z + ((ni.z + no.z) / sum) * reach }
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
      // square end, and never back past the run's other end (the side would fold over itself).
      const at = square(i, node, side)
      const along = dot({ x: hit.x - nodes[i].x, z: hit.z - nodes[i].z }, dirs[i]!)
      const behind = j === i ? along > lengths[i] : along < 0
      if (Math.hypot(hit.x - at.x, hit.z - at.z) > MITRE_LIMIT * depth(i) || behind) continue
      return hit
    }
    return square(i, node, side)
  }
  const outlines = dirs.flatMap((u, i) => {
    if (!u) return []
    const outline = [corner(i, i, 1), corner(i, i + 1, 1), corner(i, i + 1, -1), corner(i, i, -1)]
    // A run shorter than its neighbours' mitres reach turns inside out (a side running backwards): it ends square.
    const forward = (p: Vec2, q: Vec2) => dot({ x: q.x - p.x, z: q.z - p.z }, u) >= -1e-9
    if (forward(outline[0], outline[1]) && forward(outline[3], outline[2])) return [outline]
    const [a, b] = [nodes[i], nodes[i + 1]]
    return [[square(i, a, 1), square(i, b, 1), square(i, b, -1), square(i, a, -1)]]
  })
  if (!closed && outlines.length === dirs.length) {
    intoFarFace(outlines, nodes, level, 'start')
    intoFarFace(outlines, nodes, level, 'end')
  }
  return outlines
}

/**
 * v43 (SPEC v43 rule R8): an end that runs into a wall of its own level too slantwise to stop on the near face (a curve's
 * end, say) stops at the far face instead: walking each side in from the end, the corners past that face move onto the
 * side's crossing with it, a millimetre (INSIDE) short of the face. The part inside the wall is hidden; nothing pokes out of the other side. Runs stay joined:
 * a corner two runs share moves for both. At a corner of two walls, each one's far face. Changes `outlines` in place.
 */
function intoFarFace(outlines: Vec2[][], nodes: readonly Vec2[], level: readonly Seg[], end: 'start' | 'end'): void {
  const inward = end === 'start' ? nodes : [...nodes].reverse()
  const node = inward[0]
  const met = new Set(
    level
      .filter((s) => {
        const t = dot({ x: node.x - s.a.x, z: node.z - s.a.z }, s.u)
        const halfWall = Math.max(wallSides(s.wall).left, wallSides(s.wall).right)
        return overBody(s, node, MEETS) && t >= -halfWall && t <= s.length + halfWall
      })
      .map((s) => s.wall),
  )
  for (const wall of met) stopAtFarFace(outlines, inward, level.filter((s) => s.wall === wall), end)
}

/** R8 for one wall (its chords `segs`): the corners past its far face, walked in from the end, onto the side's crossing. */
function stopAtFarFace(outlines: Vec2[][], inward: readonly Vec2[], segs: readonly Seg[], end: 'start' | 'end'): void {
  const sides = wallSides(segs[0].wall)
  /** Where q lies across the wall (off its line, positive on its left) by the chord it lies beside; `beside` false past the wall's ends. */
  const place = (q: Vec2): { off: number; beside: boolean } => {
    let best: { off: number; beside: boolean; d: number } | null = null
    for (const s of segs) {
      const t = dot({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
      const off = cross({ x: q.x - s.a.x, z: q.z - s.a.z }, s.u)
      const beside = t >= -1e-9 && t <= s.length + 1e-9
      const d = beside ? Math.abs(off) : Math.hypot(Math.max(-t, t - s.length, 0), off)
      if (!best || (beside && !best.beside) || (beside === best.beside && d < best.d)) best = { off, beside, d }
    }
    return best!
  }
  // The side it comes from: where its first point clear of the wall lies. Wholly inside the wall, it is left as it is;
  // come along the wall's line from past its end, it has no far side to stop at.
  const from = inward.slice(1).map(place).find(({ off, beside }) => !beside || off > sides.left || off < -sides.right)
  if (!from || (!from.beside && from.off <= sides.left && from.off >= -sides.right)) return
  /** How far past the far face, less INSIDE, q lies, beside the wall (past its ends nothing is past it): the end stops a
   *  millimetre inside the face, not in its plane. */
  const past = (q: Vec2) => {
    const { off, beside } = place(q)
    return beside ? (from.off > 0 ? -sides.right - off : off - sides.left) + INSIDE : -Infinity
  }
  const last = outlines.length - 1
  for (const [first, second] of [
    [0, 1],
    [3, 2],
  ] as const) {
    // The side's corners from the end inward: [outline, corner] pairs.
    const walk: [number, number][] = []
    if (end === 'end') for (let i = last; i >= 0; i--) walk.push([i, second], [i, first])
    else for (let i = 0; i <= last; i++) walk.push([i, first], [i, second])
    const m = walk.findIndex(([i, k]) => past(outlines[i][k]) <= 1e-9)
    if (m <= 0) continue
    // The crossing, by halving the piece between the last corner past the face and the first not past it (a curved
    // wall's face is no straight line, and past its end nothing counts).
    let inside = outlines[walk[m][0]][walk[m][1]]
    let outside = outlines[walk[m - 1][0]][walk[m - 1][1]]
    for (let k = 0; k < 48; k++) {
      const mid = { x: (inside.x + outside.x) / 2, z: (inside.z + outside.z) / 2 }
      if (past(mid) > 0) outside = mid
      else inside = mid
    }
    const hit = inside
    for (const [i, k] of walk.slice(0, m)) outlines[i][k] = hit
  }
}
