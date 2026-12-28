// v56 (SPEC v56 rules 2 to 4): what each upright face of an upper floor's slab is painted as: the rim of a hole in it, the foot of a
// wall that stands on it, or the slab's own edge. Read on the plan, side by side of the slab; then the drawn slab, whole or
// carved, has its faces told apart by it. Pure, and tested as drawn (slabFaces.test).
import { BufferAttribute, BufferGeometry } from 'three'
import { signedArea } from '../../core/geometry'
import { isHidden } from '../../core/lockFlags'
import type { HouseDoc, Id, Side, Vec2, WallFinish } from '../../core/types'
import { restOf } from '../../core/untouched'
import type { RunLookup } from '../finishes/runs'
import { uprightFaceUVs } from '../finishes/uv'
import { clearOf, clearPrisms } from '../walls/clearance'
import { wallPrisms } from '../walls/footprint'
import { finishesAt, stripWall } from '../walls/wallShape'
import { SLAB_THICKNESS } from '../../core/constants'
import { levelIndex } from '../../core/levels'
import { rimKey } from '../../core/slabPaint'
import { standing } from './besideWalls'

/**
 * How far a slab may stand out past the face of a wall on it and its edge still wear that wall's paint: just over the
 * deepest ledge two walls on one line can make (one of 60 cm under one of 5 cm: 27.5 cm). Past it, it is a balcony or a
 * terrace, and keeps its own.
 */
export const LEDGE = 0.3

/** What one face is painted as. A hole's id is the part that makes it: a drawn opening, a stair, a cut shape. */
export type SlabFace = { kind: 'edge' } | { kind: 'wall'; id: Id; side: Side } | { kind: 'void' | 'stair' | 'shape'; id: Id }

/** A hole in a level's slabs with what makes it. */
export interface OwnedHole {
  kind: 'void' | 'stair'
  id: Id
  ring: Vec2[]
}

/** One straight piece of a wall's face on the plan, from a to b, the wall on its left as (b.z - a.z, a.x - b.x) looks out. */
export interface WallLine {
  id: Id
  side: Side
  a: Vec2
  b: Vec2
  /** a piece of a curve, drawn with chords that need not be the slab's own */
  curved: boolean
}

/** A side of a slab, the floor on its left hand: (p.z - q.z, q.x - p.x) looks away from it (slab.ts boundary). */
export type SlabSide = readonly [Vec2, Vec2]

/** A stretch of one side, in metres from its start. */
export interface Stretch {
  from: number
  to: number
  face: SlabFace
  /** how far the side stands out past its wall's face */
  out: number
}

/** a side this near a line lies in it: past the clipper's millimetres, short of a slab's lip */
const IN_LINE = 0.0015
/** the widest turn, as a sine, between a side and a wall it runs along: 3 degrees; 10 for a curve's chords (runs.ts FACING) */
const ALONG = 0.05
const ALONG_CURVE = 0.175
/** a gap between two walls' faces narrower than this shows no paint of its own */
const GAP = 0.01
/** a stretch standing out further than this has its texture laid as if it stood in its wall's face */
export const LAID = 5e-4
const EPS = 1e-6

const EDGE_FACE: SlabFace = { kind: 'edge' }
export const faceKey = (face: SlabFace): string => (face.kind === 'edge' ? 'edge' : face.kind === 'wall' ? `wall:${face.id}:${face.side}` : `${face.kind}:${face.id}`)

const linesOf = new WeakMap<object, Map<Id, WallLine[]>>()

/** The faces of the walls standing on this level's floor, each whole: an opening down to the floor leaves its foot below it. */
export function wallLines(view: HouseDoc, levelId: Id): WallLine[] {
  if (levelIndex(view, levelId) < 1) return []
  // Kept while everything but the stairs and railings is as it was: neither is read here.
  const rest = restOf(view)
  let levels = linesOf.get(rest)
  if (!levels) linesOf.set(rest, (levels = new Map()))
  let lines = levels.get(levelId)
  if (!lines) {
    lines = standing(view, levelId)
      .filter(({ wall }) => !isHidden(view, 'wall', wall))
      .flatMap(({ wall, band }) =>
        clearPrisms(wallPrisms(wall, [], SLAB_THICKNESS, band.ends, 0), clearOf(view, wall)).flatMap(({ corners }) =>
          corners.flatMap((a, i): WallLine[] => {
            const b = corners[(i + 1) % corners.length]
            if ((a.face !== 'left' && a.face !== 'right') || Math.hypot(b.x - a.x, b.z - a.z) < EPS) return []
            return [{ id: wall.id, side: a.face, a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z }, curved: wall.bulge !== 0 }]
          }),
        ),
      )
    levels.set(levelId, lines)
  }
  return lines
}

/** Those of the lines that may run along a side of this outline. */
export function linesNear(lines: readonly WallLine[], outline: readonly Vec2[]): WallLine[] {
  const [xs, zs] = [outline.map((p) => p.x), outline.map((p) => p.z)]
  const [x0, x1, z0, z1] = [Math.min(...xs) - LEDGE, Math.max(...xs) + LEDGE, Math.min(...zs) - LEDGE, Math.max(...zs) + LEDGE]
  return lines.filter(({ a, b }) => Math.max(a.x, b.x) >= x0 && Math.min(a.x, b.x) <= x1 && Math.max(a.z, b.z) >= z0 && Math.min(a.z, b.z) <= z1)
}

/** One side as a line: its start, its unit way along, and the unit way it looks. */
function lineOf([p, q]: SlabSide) {
  const length = Math.hypot(q.x - p.x, q.z - p.z)
  const u = { x: (q.x - p.x) / length, z: (q.z - p.z) / length }
  return { p, length, u, n: { x: -u.z, z: u.x } }
}
type Line = ReturnType<typeof lineOf>

/** Where a→b lies along the line, from the lesser to the greater, held to it; null when it covers none of it. */
function overlap({ p, length, u }: Line, a: Vec2, b: Vec2): [number, number] | null {
  const [s, t] = [a, b].map((c) => (c.x - p.x) * u.x + (c.z - p.z) * u.z)
  const [from, to] = [Math.max(0, Math.min(s, t)), Math.min(length, Math.max(s, t))]
  return to - from > 1e-4 ? [from, to] : null
}

/** The stretches of a side inside a hole: it lies on the hole's outline and looks into it. */
function rims(line: Line, holes: readonly OwnedHole[]): Stretch[] {
  return holes.flatMap(({ kind, id, ring }) => {
    const way = Math.sign(signedArea(ring))
    return ring.flatMap((a, i): Stretch[] => {
      const b = ring[(i + 1) % ring.length]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < EPS) return []
      // The unit way into the hole.
      const into = { x: (-way * (b.z - a.z)) / length, z: (way * (b.x - a.x)) / length }
      if (into.x * line.n.x + into.z * line.n.z < Math.sqrt(1 - ALONG_CURVE ** 2)) return []
      const on = overlap(line, a, b)
      if (!on) return []
      const off = (t: number) => Math.abs((line.p.x + line.u.x * t - a.x) * into.x + (line.p.z + line.u.z * t - a.z) * into.z)
      return off(on[0]) <= IN_LINE && off(on[1]) <= IN_LINE ? [{ from: on[0], to: on[1], face: { kind, id }, out: 0 }] : []
    })
  })
}

/** The stretches of a side a wall stands on: it runs along the wall's face, in it or out past it by no more than LEDGE. */
function feet(line: Line, walls: readonly WallLine[]): Stretch[] {
  return walls.flatMap(({ id, side, a, b, curved }): Stretch[] => {
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const w = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
    if (w.x * line.n.x + w.z * line.n.z <= 0 || Math.abs(w.x * line.n.z - w.z * line.n.x) > (curved ? ALONG_CURVE : ALONG)) return []
    const on = overlap(line, a, b)
    if (!on) return []
    const middle = (on[0] + on[1]) / 2
    const out = (line.p.x + line.u.x * middle - a.x) * w.x + (line.p.z + line.u.z * middle - a.z) * w.z
    return out >= -IN_LINE && out <= LEDGE ? [{ from: on[0], to: on[1], face: { kind: 'wall', id, side }, out }] : []
  })
}

/** The stretches in order, none over another: a rim before a wall's foot, the nearer wall before one farther in; none where nothing is. */
function settled(length: number, found: readonly Stretch[]): (Stretch | null)[] {
  const at = [...new Set([0, ...found.flatMap(({ from, to }) => [from, to]), length])].sort((s, t) => s - t)
  const out: { from: number; to: number; best: Stretch | null }[] = []
  for (let k = 1; k < at.length; k++) {
    const [from, to] = [at[k - 1], at[k]]
    if (to - from < 1e-7) continue
    const middle = (from + to) / 2
    let best: Stretch | null = null
    for (const one of found) {
      if (one.from > middle || one.to < middle) continue
      const rank = (s: Stretch) => (s.face.kind === 'wall' ? 1 + Math.abs(s.out) : 0)
      if (!best || rank(one) < rank(best) - EPS) best = one
    }
    const last = out.at(-1)
    if (last && last.best === best) last.to = to
    else out.push({ from, to, best })
  }
  return out.map(({ from, to, best }) => (best ? { ...best, from, to } : from === 0 && to === length ? null : { from, to, face: EDGE_FACE, out: 0 }))
}

/**
 * What each side of a slab is painted as, stretch by stretch along it; a side of the slab's own paint alone has none. At a
 * corner of the house the slab may stand out past both walls: the corner of the ledge there is theirs, each wall's up to it,
 * and so is the short step between two walls in one line of which one stands farther out.
 */
export function sideStretches(sides: readonly SlabSide[], walls: readonly WallLine[], holes: readonly OwnedHole[]): Stretch[][] {
  const lines = sides.map((side) => lineOf(side))
  const all = lines.map((line) => settled(line.length, [...rims(line, holes), ...feet(line, walls)]).filter((one) => one !== null))
  // The sides of a ring run on from one to the next, q of one being p of the other.
  const key = ({ x, z }: Vec2) => `${Math.round(x * 1e5)},${Math.round(z * 1e5)}`
  const starting = new Map(sides.map(([p], i) => [key(p), i]))
  /** the last stretch of a side a wall stands on, and how much of the side is left past it (or, at its start, before it) */
  const foot = (i: number, end: 'first' | 'last') => {
    const list = end === 'first' ? all[i] : [...all[i]].reverse()
    const k = list.findIndex(({ face }) => face.kind !== 'edge')
    const one = list[k]
    return one?.face.kind === 'wall' && k <= 1 ? { one, left: end === 'first' ? one.from : lines[i].length - one.to } : null
  }
  /** where the wall's own face ends, on the plan: the stretch's end moved in by how far the slab stands out */
  const faceEnd = (i: number, { from, to, out }: Stretch, end: 'first' | 'last'): Vec2 => {
    const { p, u, n } = lines[i]
    const t = end === 'first' ? from : to
    return { x: p.x + u.x * t - n.x * out, z: p.z + u.z * t - n.z * out }
  }
  const joined: (() => void)[] = []
  sides.forEach(([, q], i) => {
    const next = starting.get(key(q))
    if (next === undefined) return
    const [mine, theirs] = [foot(i, 'last'), foot(next, 'first')]
    if (mine && theirs) {
      const [s, t] = [faceEnd(i, mine.one, 'last'), faceEnd(next, theirs.one, 'first')]
      if (Math.hypot(s.x - t.x, s.z - t.z) > 2 * GAP) return
      joined.push(() => {
        mine.one.to = lines[i].length
        theirs.one.from = 0
      })
      return
    }
    // A step: a whole short side with a wall's foot up to both its ends takes the one standing farther out.
    if (!mine || all[next].length || lines[next].length > LEDGE || mine.left > GAP) return
    const after = starting.get(key(sides[next][1]))
    const beyond = after === undefined ? null : foot(after, 'first')
    if (!beyond || beyond.left > GAP) return
    const { p, n } = lines[next]
    const middle = lines[i]
    const behind = (middle.p.x - p.x) * n.x + (middle.p.z - p.z) * n.z < 0
    joined.push(() => all[next].push({ from: 0, to: lines[next].length, face: (behind ? mine : beyond).one.face, out: 0 }))
  })
  for (const join of joined) join()
  return all.map((list) => closed(list))
}

/** The stretches without the slivers between two walls' feet, and without what a joined one now covers. */
function closed(list: readonly Stretch[]): Stretch[] {
  return list.flatMap((one, k): Stretch[] => {
    if (one.face.kind !== 'edge') {
      const next = list[k + 1]
      const sliver = next?.face.kind === 'edge' && next.to - next.from <= GAP && list[k + 2]?.face.kind === 'wall' && one.face.kind === 'wall'
      return [sliver ? { ...one, to: next.to } : one]
    }
    const [before, after] = [list[k - 1], list[k + 1]]
    const [from, to] = [Math.max(one.from, before?.to ?? 0), Math.min(one.to, after?.from ?? Infinity)]
    if (before?.face.kind === 'wall' && after?.face.kind === 'wall' && one.to - one.from <= GAP) return []
    return to - from > EPS ? [{ ...one, from, to }] : []
  })
}

/** What a drawn slab's triangles are painted as, kept on its geometry: `faces[owner[triangle]]`, and none for its top. */
export interface FacedSlab {
  faces: readonly SlabFace[]
  owner: Uint16Array
}
export const NO_FACE = 0xffff
export const facedSlab = (geometry: BufferGeometry): FacedSlab | undefined => geometry.userData.faced as FacedSlab | undefined

/** All that a slab's faces are told apart by, for one drawn in one paint all round, which nothing but the brush asks it of. */
interface Facing {
  sides: readonly SlabSide[]
  stretches: readonly (readonly Stretch[])[]
  faces: readonly SlabFace[]
  lift: number
  runs: readonly RunLookup[]
}
const facings = new WeakMap<BufferGeometry, { facing: Facing; made?: BufferGeometry }>()

/** Keeps what a slab drawn as it is would be told apart by, or (null) that there is nothing to tell. */
export const faceLater = (geometry: BufferGeometry, facing: Facing | null): void => void (facing ? facings.set(geometry, { facing }) : facings.delete(geometry))

/** The slab with its faces told apart, itself where it is drawn so; undefined for one with no faces to tell. Never drawn when made here. */
export function facedOf(geometry: BufferGeometry): BufferGeometry | undefined {
  if (facedSlab(geometry)) return geometry
  const later = facings.get(geometry)
  if (!later) return undefined
  const { sides, stretches, faces, lift, runs } = later.facing
  return (later.made ??= facedGeometry(geometry, sides, stretches, faces, faces.map(() => 1), lift, runs))
}

/** What the slab is painted as where a ray met this triangle of it, over this point of the plan. */
export function faceAt(geometry: BufferGeometry, triangle: number, at: Vec2): SlabFace {
  const faced = facedSlab(geometry)
  if (faced) return faced.faces[faced.owner[triangle]] ?? EDGE_FACE
  const later = facings.get(geometry)
  if (!later) return EDGE_FACE
  const { sides, stretches } = later.facing
  const lines = sides.map(lineOf)
  const [position, index] = [geometry.getAttribute('position'), geometry.getIndex()]
  const corners = [0, 1, 2].map((k) => index?.getX(triangle * 3 + k) ?? triangle * 3 + k)
  const side = sideOf(corners.map((k) => [position.getX(k), position.getY(k), position.getZ(k)]), lines)
  if (side < 0) return EDGE_FACE
  const { p, u } = lines[side]
  const along = (at.x - p.x) * u.x + (at.z - p.z) * u.z
  // As facedGeometry cuts it: the first and the last reach as far as the side does.
  return (stretches[side].find(({ to }) => along <= to) ?? stretches[side].at(-1))?.face ?? EDGE_FACE
}

/** the slab's groups: its top, then its edge and underside; a cut shape's faces come from CUT on (cutGroup) */
const [TOP, CUT] = [0, 2]
const cutGroups = new Map<Id, number>()
const cutOfGroup: Id[] = []

/** The group the faces a cut shape opens in a slab take: the same for a shape as long as the page is open. */
export function cutGroup(id: Id): number {
  let at = cutGroups.get(id)
  if (at === undefined) {
    cutGroups.set(id, (at = cutOfGroup.length))
    cutOfGroup.push(id)
  }
  return CUT + at
}

/** Whether a cut shape opened faces in it, whose groups have no material of their own (cutGroup): it is never drawn as it is. */
export const carved = (geometry: BufferGeometry): boolean => geometry.groups.some(({ materialIndex = 0 }) => materialIndex >= CUT)

/** Every face a slab drawn as `geometry` may have, the slab's own first. */
export function facesIn(geometry: BufferGeometry, stretches: readonly (readonly Stretch[])[]): SlabFace[] {
  const found = new Map<string, SlabFace>([['edge', EDGE_FACE]])
  const add = (face: SlabFace) => void (found.has(faceKey(face)) || found.set(faceKey(face), face))
  for (const list of stretches) for (const { face } of list) add(face)
  for (const { materialIndex = 0 } of geometry.groups) if (materialIndex >= CUT) add({ kind: 'shape', id: cutOfGroup[materialIndex - CUT] })
  return [...found.values()]
}

/** One corner: its place, its normal and its texture. */
type Corner = readonly number[]
const [X, Z, U, SIZE] = [0, 2, 6, 8]

/** The part of a convex polygon from `least` on along the way `u` from `p`; with `turn` -1, up to it. */
function past(polygon: readonly Corner[], p: Vec2, u: Vec2, least: number, turn: 1 | -1): Corner[] {
  const off = (c: Corner) => turn * ((c[X] - p.x) * u.x + (c[Z] - p.z) * u.z - least)
  return polygon.flatMap((a, i): Corner[] => {
    const b = polygon[(i + 1) % polygon.length]
    const [s, t] = [off(a), off(b)]
    const kept = s >= 0 ? [a] : []
    if ((s > 0 && t < 0) || (s < 0 && t > 0)) kept.push(a.map((v, k) => v + ((b[k] - v) * s) / (s - t)))
    return kept
  })
}

/**
 * The slab with each upright face cut where its paint changes, its triangles in groups by material: `rank` gives each of
 * `faces` its material's place (from 1; the top is 0). A stretch standing out past its wall takes its texture as if it
 * stood in the wall's face, so a pattern runs on down over the ledge (`lift` and `runs` as uprightFaceUVs takes them).
 */
export function facedGeometry(
  shown: BufferGeometry,
  sides: readonly SlabSide[],
  stretches: readonly (readonly Stretch[])[],
  faces: readonly SlabFace[],
  rank: readonly number[],
  lift: number,
  runs: readonly RunLookup[],
): BufferGeometry {
  const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) => shown.getAttribute(name))
  const index = shown.getIndex()
  const placeOf = new Map(faces.map((face, i) => [faceKey(face), i]))
  const lines = sides.map(lineOf)
  const top: Corner[] = []
  const by: Corner[][] = faces.map(() => [])
  /** triangles standing out past their wall, by how far and which way: laid in its face below */
  const ledges: { face: number; at: number; dx: number; dz: number }[] = []
  const corner = (i: number): Corner => {
    const k = index ? index.getX(i) : i
    return [position.getX(k), position.getY(k), position.getZ(k), normal.getX(k), normal.getY(k), normal.getZ(k), uv.getX(k), uv.getY(k)]
  }
  for (const { start, count, materialIndex = 0 } of shown.groups) {
    for (let i = start; i + 2 < start + count; i += 3) {
      const triangle = [corner(i), corner(i + 1), corner(i + 2)]
      if (materialIndex === TOP) {
        top.push(...triangle)
        continue
      }
      if (materialIndex >= CUT) {
        by[placeOf.get(faceKey({ kind: 'shape', id: cutOfGroup[materialIndex - CUT] }))!].push(...triangle)
        continue
      }
      const at = sideOf(triangle, lines)
      const list = at < 0 ? [] : stretches[at]
      if (!list.length) {
        by[0].push(...triangle)
        continue
      }
      const { p, u, n } = lines[at]
      list.forEach(({ from, to, face, out }, k) => {
        // The first and last reach as far as the side does: a corner a hair past its end is no paint of its own.
        let part: readonly Corner[] = triangle
        if (k > 0) part = past(part, p, u, from, 1)
        if (k < list.length - 1) part = past(part, p, u, to, -1)
        const place = placeOf.get(faceKey(face))!
        for (let j = 1; j + 1 < part.length; j++) {
          if (Math.abs(out) > LAID) ledges.push({ face: place, at: by[place].length, dx: -n.x * out, dz: -n.z * out })
          by[place].push(part[0], part[j], part[j + 1])
        }
      })
    }
  }
  laidInFace(by, ledges, lift, runs)
  const order = faces.map((_, i) => i).sort((a, b) => rank[a] - rank[b] || a - b)
  const corners = [...top, ...order.flatMap((i) => by[i])]
  const made = new BufferGeometry()
  const attribute = (from: number, size: number) => new BufferAttribute(Float32Array.from(corners.flatMap((c) => c.slice(from, from + size))), size)
  made.setAttribute('position', attribute(X, 3))
  made.setAttribute('normal', attribute(3, 3))
  made.setAttribute('uv', attribute(U, SIZE - U))
  made.userData = { ...shown.userData }
  const owner = new Uint16Array(corners.length / 3).fill(NO_FACE)
  let start = top.length
  if (start) made.addGroup(0, start, TOP)
  for (const i of order) {
    const count = by[i].length
    if (!count) continue
    owner.fill(i, start / 3, (start + count) / 3)
    const last = made.groups.at(-1)
    if (last?.materialIndex === rank[i]) last.count += count
    else made.addGroup(start, count, rank[i])
    start += count
  }
  made.userData.faced = { faces, owner } satisfies FacedSlab
  return made
}

/** The side of the slab an upright triangle lies in, or -1 (the underside, or a face that is no side). */
function sideOf(triangle: readonly Corner[], lines: readonly Line[]): number {
  const [a, b, c] = triangle
  const cross = (i: number, j: number) => (b[i] - a[i]) * (c[j] - a[j]) - (b[j] - a[j]) * (c[i] - a[i])
  const [nx, ny, nz] = [cross(1, 2), cross(2, 0), cross(0, 1)]
  const across = Math.hypot(nx, nz)
  if (across <= Math.abs(ny)) return -1
  return lines.findIndex(({ p, length, u, n }) => {
    if ((nx * n.x + nz * n.z) / across < 0.999) return false
    return triangle.every((v) => {
      const [dx, dz] = [v[X] - p.x, v[Z] - p.z]
      const along = dx * u.x + dz * u.z
      return Math.abs(dx * n.x + dz * n.z) <= IN_LINE / 3 && along >= -IN_LINE && along <= length + IN_LINE
    })
  })
}

/** Lays the texture of these triangles as if each stood in its wall's face. */
function laidInFace(by: Corner[][], ledges: readonly { face: number; at: number; dx: number; dz: number }[], lift: number, runs: readonly RunLookup[]): void {
  if (!ledges.length) return
  const moved = new BufferGeometry()
  const places = ledges.flatMap(({ face, at, dx, dz }) => [0, 1, 2].flatMap((k) => [by[face][at + k][0] + dx, by[face][at + k][1], by[face][at + k][2] + dz]))
  moved.setAttribute('position', new BufferAttribute(Float32Array.from(places), 3))
  const uv = uprightFaceUVs(moved, undefined, { lift, runs }).getAttribute('uv')
  ledges.forEach(({ face, at }, i) => {
    for (let k = 0; k < 3; k++) by[face][at + k] = [...by[face][at + k].slice(0, U), uv.getX(i * 3 + k), uv.getY(i * 3 + k)]
  })
}

/** What a face wears: a wall's foot the finish of that side there, a hole's rim its own, else the slab's (`edge`). */
export function faceFinish(view: HouseDoc, levelId: Id, face: SlabFace, edge: WallFinish): WallFinish {
  switch (face.kind) {
    case 'edge':
      return edge
    case 'wall': {
      const wall = view.walls[face.id]
      return wall ? finishesAt(stripWall(wall), SLAB_THICKNESS)[face.side] : edge
    }
    case 'void':
      return view.voids[face.id]?.rim ?? edge
    case 'stair':
      return view.stairs[face.id]?.rim ?? edge
    case 'shape':
      return rimOf(view, face.id, levelId) ?? edge
  }
}

const rimOf = (doc: HouseDoc, id: Id, levelId: Id): WallFinish | undefined => {
  const shape = doc.shapes[id]
  return shape?.rims?.[rimKey(doc, shape.levelId, levelId)]
}
