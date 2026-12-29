// v43 (SPEC v43 J2): one texture rule for every upright face. u runs along a face to your right as you face it, in
// metres. Faces joined without a real corner (W2's 45°: round a curve, through a join in line) form a run, and u runs
// on from face to face along it. A run's longest face takes u at its place in the house (a point's distance along the
// face's way from the house's origin), as a straight face on its own does, so straight faces in one plane agree however
// the house is cut into parts; the faces on from it carry its u on, and a closed run starts again where its longest face
// starts. Pure, and tested.
import type { Vec2 } from '../../core/types'

/** Faces meeting at less than a real corner carry one pattern on (W2's 45°, the fit check's CORNER). */
const CORNER = Math.cos(Math.PI / 4)
/** Two faces' ends this close meet. */
const JOIN = 0.001
/**
 * A face with a corner or its middle this close to a run's face's plane, facing its way within FACING, lies in it: a
 * solid railing round a curve takes chords of its own (railSteps: up to 5 mm in, turned up to 15°), which cross the
 * run's at their ends; 10° is the fit check's CURVE.
 */
const PLANE = 0.003
const FACING = Math.cos((10 * Math.PI) / 180)
/** A face past a run's open end by up to this lies in it still: an overhang (a roof reaches at most a metre out). */
const CARRY = 1
/** The lookup's grid, metres. */
const CELL = 1
/** Join cells each way from the origin a key can tell apart (a kilometre of JOIN cells). */
const CELLS = 1 << 20

/** One straight piece of an upright face in plan, from a to b (either way round), facing `facing` (any length). */
export interface PlanFace {
  a: Vec2
  b: Vec2
  facing: Vec2
}

/** A face laid: u at a plan point p on it is c + p·d. */
export interface LaidFace {
  /** where it starts and ends, u growing from a to b */
  a: Vec2
  b: Vec2
  /** the unit way a → b, to your right as you face it */
  d: Vec2
  /** the unit way it faces */
  n: Vec2
  c: number
  /** which of the faces laid it is */
  source: number
  /** its run, and its place along it (a closed run's from its break) */
  run: number
  at: number
  /** u carries on past a (the first face of an open run) or past b (the last) */
  open: readonly [boolean, boolean]
  /** its run starts again at this face's a: a closed run's one place, or where it comes back into a run out of step */
  breaks: boolean
  /** the face of a run laid before that it lies in and takes its u from, if any */
  from: LaidFace | null
}

const dot = (p: Vec2, q: Vec2) => p.x * q.x + p.z * q.z

/**
 * The faces in runs, each laid: chained where one's end meets the next's start and they turn less than a real corner;
 * then each run shifted so its faces agree with other runs' lying in one plane with them, up to a metre apart along it
 * (`fixed`: sets of runs laid before, first; a floor's edge with the walls'). Runs not tied to those keep the one with the
 * longest face as laid.
 */
export function layRuns(faces: readonly PlanFace[], before: readonly RunLookup[] = []): LaidFace[] {
  const pieces = faces.flatMap((face, source) => {
    const size = Math.hypot(face.facing.x, face.facing.z)
    if (size === 0) return []
    const way = { x: face.facing.z / size, z: -face.facing.x / size }
    const [a, b] = (face.b.x - face.a.x) * way.x + (face.b.z - face.a.z) * way.z < 0 ? [face.b, face.a] : [face.a, face.b]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) return []
    const d = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    return [{ a, b, d, n: { x: -d.z, z: d.x }, length, source }]
  })
  // Where each face starts, on a grid of JOIN cells.
  const starts = new Map<number, number[]>()
  const cellOf = (p: Vec2) => [Math.floor(p.x / JOIN), Math.floor(p.z / JOIN)]
  const cellKey = (x: number, z: number) => (x + CELLS) * 2 * CELLS + z + CELLS
  pieces.forEach((piece, i) => {
    const [x, z] = cellOf(piece.a)
    const key = cellKey(x, z)
    const list = starts.get(key)
    if (list) list.push(i)
    else starts.set(key, [i])
  })
  // Each face's next: the start within JOIN of its end turned least, under a real corner; a face taken by two keeps the straighter.
  const next = pieces.map((piece, i) => {
    const [cx, cz] = cellOf(piece.b)
    let best = -1
    let straightest = CORNER
    for (let gx = cx - 1; gx <= cx + 1; gx++)
      for (let gz = cz - 1; gz <= cz + 1; gz++)
        for (const j of starts.get(cellKey(gx, gz)) ?? []) {
          const turn = dot(piece.d, pieces[j].d)
          if (j === i || Math.hypot(pieces[j].a.x - piece.b.x, pieces[j].a.z - piece.b.z) > JOIN || turn <= straightest) continue
          ;[best, straightest] = [j, turn]
        }
    return best
  })
  const prev = pieces.map(() => -1)
  next.forEach((j, i) => {
    if (j < 0) return
    const held = prev[j]
    if (held < 0 || dot(pieces[i].d, pieces[j].d) > dot(pieces[held].d, pieces[j].d)) {
      if (held >= 0) next[held] = -1
      prev[j] = i
    } else next[i] = -1
  })
  const laid: LaidFace[] = []
  const seeded = new Set<number>()
  const runOf = pieces.map(() => -1)
  const lay = (chain: number[], closed: boolean) => {
    const run = laid.length ? laid.at(-1)!.run + 1 : 0
    chain.forEach((i) => (runOf[i] = run))
    // The longest face lies at its place; ties go to the one starting at the least x, then z.
    let anchor = 0
    chain.forEach((i, k) => {
      const [p, q] = [pieces[i], pieces[chain[anchor]]]
      if (p.length > q.length + 1e-9 || (Math.abs(p.length - q.length) <= 1e-9 && (p.a.x < q.a.x - 1e-9 || (Math.abs(p.a.x - q.a.x) <= 1e-9 && p.a.z < q.a.z)))) anchor = k
    })
    const c = chain.map(() => 0)
    const joint = (i: number, j: number) => ({ x: (pieces[i].b.x + pieces[j].a.x) / 2, z: (pieces[i].b.z + pieces[j].a.z) / 2 })
    const count = chain.length
    // On from the anchor: round a closed run to the face before it; along an open one to its end, and back to its start.
    const ahead = closed ? count - 1 : count - 1 - anchor
    for (let step = 1; step <= ahead; step++) {
      const [k, m] = [(anchor + step - 1) % count, (anchor + step) % count]
      const at = joint(chain[k], chain[m])
      c[m] = c[k] + dot(at, pieces[chain[k]].d) - dot(at, pieces[chain[m]].d)
    }
    if (!closed)
      for (let k = anchor - 1; k >= 0; k--) {
        const at = joint(chain[k], chain[k + 1])
        c[k] = c[k + 1] + dot(at, pieces[chain[k + 1]].d) - dot(at, pieces[chain[k]].d)
      }
    // A face lying in one of the runs laid before takes its u there (along its own way, where it touches the run: of its
    // middle and ends, the nearest the run's plane, so one turning away from a joint in it carries the run on from the
    // joint); faces between carry it on, from the first that lies in one round a closed run, and back to the start of an
    // open one. Where a run comes back into one out of step, it starts again (the two ways there differ in length).
    const from = chain.map((i) => {
      const piece = pieces[i]
      for (const lookup of before) {
        const found = lookup.find(piece.n, [piece.a, piece.b])
        if (found) return found
      }
      return null
    })
    const seeds = chain.map((i, k) => {
      const [piece, found] = [pieces[i], from[k]]
      if (!found) return null
      const plane = dot(found.n, found.a)
      const off = (p: Vec2) => Math.abs(dot(found.n, p) - plane)
      let touch = { x: (piece.a.x + piece.b.x) / 2, z: (piece.a.z + piece.b.z) / 2 }
      for (const end of [piece.a, piece.b]) if (off(end) < off(touch) - 1e-9) touch = end
      return found.c + dot(touch, found.d) - dot(touch, piece.d)
    })
    const first = seeds.findIndex((seed) => seed !== null)
    const restarts = new Set<number>()
    if (first >= 0) {
      seeded.add(run)
      const across = (k: number, m: number) => {
        const at = joint(chain[k], chain[m])
        return dot(at, pieces[chain[k]].d) - dot(at, pieces[chain[m]].d)
      }
      c[first] = seeds[first]!
      for (let step = 1; step <= (closed ? count : count - 1 - first); step++) {
        const [k, m] = [(first + step - 1) % count, (first + step) % count]
        const carried = c[k] + across(k, m)
        const seed = seeds[m]
        if (seed !== null && Math.abs(seed - carried) > SAME_PLANE) restarts.add(m)
        c[m] = seed ?? carried
      }
      if (!closed) for (let k = first - 1; k >= 0; k--) c[k] = c[k + 1] - across(k, k + 1)
    } else if (closed) restarts.add(anchor)
    // Its place along the run: from the start of an open one, from where a closed one starts again.
    const origin = closed ? (first >= 0 ? first : anchor) : 0
    chain.forEach((i, k) => {
      const { a, b, d, n, source } = pieces[i]
      laid.push({ a, b, d, n, c: c[k], source, run, at: (k - origin + count) % count, open: [!closed && k === 0, !closed && k === count - 1], breaks: restarts.has(k), from: from[k] })
    })
  }
  const walk = (start: number) => {
    const chain: number[] = []
    for (let i = start; i >= 0 && runOf[i] === -1; i = next[i]) {
      chain.push(i)
      runOf[i] = -2
    }
    return chain
  }
  pieces.forEach((_, i) => prev[i] < 0 && lay(walk(i), false))
  pieces.forEach((_, i) => runOf[i] === -1 && lay(walk(i), true))
  alignPlanes(laid, seeded)
  return laid
}

/** Faces this close in the way they face (unit vectors' parts) and across (metres) lie in one plane. */
const SAME_TURN = 2e-3
const SAME_PLANE = 0.001

/** Shifts each run's u by one amount so faces of different runs in one plane agree (see layRuns). */
function alignPlanes(laid: LaidFace[], seeded: ReadonlySet<number>) {
  // The faces in each plane: binned by the way they face and how far out, a neighbouring bin looked in too.
  type Plane = { n: Vec2; off: number; faces: LaidFace[] }
  const planes = new Map<number, Plane[]>()
  const place = (face: LaidFace) => {
    const off = dot(face.n, face.a)
    const [xi, zi, oi] = [Math.round(face.n.x / SAME_TURN), Math.round(face.n.z / SAME_TURN), Math.round(off / SAME_PLANE)]
    for (let x = xi - 1; x <= xi + 1; x++)
      for (let z = zi - 1; z <= zi + 1; z++)
        for (let o = oi - 1; o <= oi + 1; o++) {
          const plane = planes.get(planeBin(x, z, o))?.find((p) => Math.abs(p.n.x - face.n.x) <= SAME_TURN && Math.abs(p.n.z - face.n.z) <= SAME_TURN && Math.abs(p.off - off) <= SAME_PLANE)
          if (plane) return void plane.faces.push(face)
        }
    const key = planeBin(xi, zi, oi)
    const list = planes.get(key)
    const plane = { n: face.n, off, faces: [face] }
    if (list) list.push(plane)
    else planes.set(key, [plane])
  }
  laid.forEach(place)
  // Ties between runs: in each plane, faces in order along it, each tied to the one before within CARRY of it.
  const ties = new Map<number, { to: number; by: number; at: Vec2 }[]>()
  const tie = (from: number, to: number, by: number, at: Vec2) => {
    const list = ties.get(from)
    if (list) list.push({ to, by, at })
    else ties.set(from, [{ to, by, at }])
  }
  for (const list of planes.values())
    for (const { n, faces } of list) {
      if (faces.length < 2) continue
      // Along the plane's one way (each face's own would put faces turned a hair apart far from the origin out of step).
      const way = { x: n.z, z: -n.x }
      const along = faces.map((face) => ({ face, from: Math.min(dot(face.a, way), dot(face.b, way)), to: Math.max(dot(face.a, way), dot(face.b, way)) })).sort((p, q) => p.from - q.from)
      let reach = along[0]
      for (let k = 1; k < along.length; k++) {
        const next = along[k]
        const [a, b] = [reach.face.run, next.face.run]
        if (next.from <= reach.to + CARRY && a !== b && !(seeded.has(a) && seeded.has(b))) {
          // u agrees where c + p·d does, where they meet: the later run's shift is the earlier's plus the difference in
          // u there (in c alone only for faces facing exactly one way).
          const at = next.face.a
          const by = reach.face.c + dot(at, reach.face.d) - next.face.c - dot(at, next.face.d)
          tie(a, b, by, at)
          tie(b, a, -by, at)
        }
        if (next.to > reach.to) reach = next
      }
    }
  // Each run's shift: the runs laid from runs before stay as they are, all at once (one reached through another would
  // be moved); then from each remaining run with the longest face; first found wins.
  const shift = new Map<number, number>()
  const spread = (starts: readonly number[]) => {
    const queue = starts.filter((start) => !shift.has(start))
    for (const start of queue) shift.set(start, 0)
    for (let i = 0; i < queue.length; i++)
      for (const { to, by } of ties.get(queue[i]) ?? []) {
        if (shift.has(to)) continue
        shift.set(to, shift.get(queue[i])! + by)
        queue.push(to)
      }
  }
  spread([...seeded])
  const longest = [...laid].sort((p, q) => Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) - Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z))
  for (const face of longest) spread([face.run])
  for (const face of laid) face.c += shift.get(face.run) ?? 0
  // What one shift a run could not make agree (for the fit check's notes): ties left out by more than a millimetre.
  tiesLeft.length = 0
  for (const [from, list] of ties)
    for (const { to, by, at } of list) {
      const off = shift.get(to)! - shift.get(from)! - by
      if (Math.abs(off) > SAME_PLANE && from < to) tiesLeft.push({ at, by: off })
    }
}

/** A plane's bin, as one number (as uv.ts's). */
const planeBin = (xi: number, zi: number, oi: number) => xi + 600 + 1201 * (zi + 600 + 1201 * oi)

/** The last layRuns' ties between runs in one plane that one shift per run left out of agreement (a debug read). */
export const tiesLeft: { at: Vec2; by: number }[] = []

/** The most a side may turn from a face `near` gives for it: well past FACING, for a side cut short is turned a little by the clipper's grid. */
const NEARLY = Math.cos(Math.PI / 6)
/** what the clipper's grid may move an end of a side by, with room to spare */
const HAIR = 0.003

/** The laid faces, found by place. */
export class RunLookup {
  private readonly grid = new Map<string, LaidFace[]>()
  /** each face's box on the plan, as far as it reaches */
  private readonly boxes: [x0: number, x1: number, z0: number, z1: number][] = []

  constructor(readonly faces: readonly LaidFace[]) {
    for (const face of faces) {
      const [a, b] = this.reach(face)
      this.boxes.push([Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)])
      const [x0, x1] = [Math.floor((Math.min(a.x, b.x) - PLANE) / CELL), Math.floor((Math.max(a.x, b.x) + PLANE) / CELL)]
      const [z0, z1] = [Math.floor((Math.min(a.z, b.z) - PLANE) / CELL), Math.floor((Math.max(a.z, b.z) + PLANE) / CELL)]
      for (let x = x0; x <= x1; x++)
        for (let z = z0; z <= z1; z++) {
          const list = this.grid.get(`${x},${z}`)
          if (list) list.push(face)
          else this.grid.set(`${x},${z}`, [face])
        }
    }
  }

  /** Its ends, carried on past an open end. */
  private reach(face: LaidFace): [Vec2, Vec2] {
    const [before, after] = face.open.map((open) => (open ? CARRY : 0))
    return [
      { x: face.a.x - face.d.x * before, z: face.a.z - face.d.z * before },
      { x: face.b.x + face.d.x * after, z: face.b.z + face.d.z * after },
    ]
  }

  /**
   * v56: every face `find` could give for a piece of one of these sides, or for one up to `inwards` metres in from it (a side
   * from p to q looks along (p.z - q.z, q.x - p.x), as a slab's do): a lookup of these alone finds the same. A few more are among
   * them, never one too few. In the order they are kept in, as a tie goes to the first.
   */
  near(sides: readonly (readonly [Vec2, Vec2])[], inwards: number): LaidFace[] {
    const room = inwards + HAIR
    const lines = sides.map(([p, q]) => {
      const length = Math.hypot(q.x - p.x, q.z - p.z)
      return { p, q, n: { x: (p.z - q.z) / length, z: (q.x - p.x) / length } }
    })
    const [xs, zs] = [sides.flatMap(([p, q]) => [p.x, q.x]), sides.flatMap(([p, q]) => [p.z, q.z])]
    // A long side turned from a face by FACING lies off its plane where the two lie side by side.
    const slack = room + PLANE + JOIN + Math.max(0, ...sides.map(([p, q]) => Math.hypot(q.x - p.x, q.z - p.z))) * Math.sin(Math.PI / 6)
    const [x0, x1, z0, z1] = [Math.min(...xs) - slack, Math.max(...xs) + slack, Math.min(...zs) - slack, Math.max(...zs) + slack]
    return this.faces.filter((face, i) => {
      const box = this.boxes[i]
      if (box[1] < x0 || box[0] > x1 || box[3] < z0 || box[2] > z1) return false
      const plane = dot(face.n, face.a)
      const [from, to] = this.reach(face).map((end) => dot(face.d, end))
      const facing = lines.filter(({ n }) => dot(face.n, n) >= NEARLY)
      // Asked apart: sides in line are laid as one piece, which may meet the plane at one of them and the face along another.
      return (
        facing.some(({ p, q }) => {
          const [s, t] = [dot(face.n, p) - plane, dot(face.n, q) - plane]
          return Math.min(s, t) - room <= PLANE && Math.max(s, t) + HAIR >= -PLANE
        }) &&
        facing.some(({ p, q }) => {
          const [s, t] = [dot(face.d, p), dot(face.d, q)]
          return Math.max(s, t) + room >= from - JOIN && Math.min(s, t) - room <= to + JOIN
        })
      )
    })
  }

  /**
   * The laid face an upright triangle lies in: facing its way (`n`, a unit vector in plan) within 10°, a corner or its
   * middle within 3 mm of the face's plane, and reaching along it into the face (past an open end, up to a metre). The
   * nearest (by its middle) if several.
   */
  find(n: Vec2, corners: readonly Vec2[]): LaidFace | null {
    const middle = { x: corners.reduce((s, p) => s + p.x, 0) / corners.length, z: corners.reduce((s, p) => s + p.z, 0) / corners.length }
    const seen = new Set<LaidFace>()
    let best: LaidFace | null = null
    let nearest = Infinity
    // Every cell along it (a long piece overlapping a short face anywhere along it), from a corner to the one furthest off.
    const far = corners.reduce((q, p) => (Math.hypot(p.x - corners[0].x, p.z - corners[0].z) > Math.hypot(q.x - corners[0].x, q.z - corners[0].z) ? p : q), corners[0])
    for (const cell of cellsAlong(corners[0], far)) {
      for (const face of this.grid.get(cell) ?? []) {
        if (seen.has(face)) continue
        seen.add(face)
        if (dot(face.n, n) < FACING) continue
        const plane = dot(face.n, face.a)
        const off = Math.abs(dot(face.n, middle) - plane)
        if (Math.min(off, ...corners.map((q) => Math.abs(dot(face.n, q) - plane))) > PLANE) continue
        const [from, to] = this.reach(face).map((q) => dot(face.d, q))
        const along = corners.map((q) => dot(face.d, q))
        if (Math.max(...along) < from - JOIN || Math.min(...along) > to + JOIN) continue
        const m = dot(face.d, middle)
        const [start, end] = [dot(face.d, face.a), dot(face.d, face.b)]
        const score = off + Math.max(0, start - m, m - end)
        if (score < nearest) [best, nearest] = [face, score]
      }
    }
    return best
  }
}

/** The CELL cells a segment passes through, as RunLookup keys them, from p's to q's. */
function cellsAlong(p: Vec2, q: Vec2): string[] {
  let [x, z] = [Math.floor(p.x / CELL), Math.floor(p.z / CELL)]
  const [x1, z1] = [Math.floor(q.x / CELL), Math.floor(q.z / CELL)]
  const [dx, dz] = [q.x - p.x, q.z - p.z]
  const [sx, sz] = [Math.sign(dx), Math.sign(dz)]
  // How far along (0 at p, 1 at q) the next border across x, and across z, is; and how far one cell is.
  let tx = dx === 0 ? Infinity : ((x + (sx > 0 ? 1 : 0)) * CELL - p.x) / dx
  let tz = dz === 0 ? Infinity : ((z + (sz > 0 ? 1 : 0)) * CELL - p.z) / dz
  const [ex, ez] = [dx === 0 ? Infinity : CELL / Math.abs(dx), dz === 0 ? Infinity : CELL / Math.abs(dz)]
  const cells = [`${x},${z}`]
  for (let steps = Math.abs(x1 - x) + Math.abs(z1 - z); steps > 0; steps--) {
    if (tx < tz) [x, tx] = [x + sx, tx + ex]
    else [z, tz] = [z + sz, tz + ez]
    cells.push(`${x},${z}`)
  }
  return cells
}
