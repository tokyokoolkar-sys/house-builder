// What a pitched roof meets at its edges, as the doc has it: the faces of the walls it is built on (SPEC R2 rule P2) and
// the taller walls it stops at, those of the level above (v49 round 2 Q5) and those of its own level that rise past it
// (SPEC v51 rule 16). Kept apart from edgeSupports, which the roof builder reads: whether a wall rises past the roof is
// read off the roof as built.
import { byList } from '../../core/byList'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { levelAbove, levelBase, levelTop, wallsAbove, wallsOnLevel, wallTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { faceToward, wallThickness } from '../../core/wallFaces'
import { footprintFaces, footprintRing } from '../walls/footprintRing'
import { wallJoins } from '../walls/joins'
import { asOneLevel } from '../walls/wallShape'
import { coneAtWall, coneCuts, coneOver } from './coneCuts'
import { builtFootprint, covering, HALF_WALL, holding, near, ON_LINE, pastEnd, REACHES, stretchesOn, type EdgeFace, type StopRun, type Stretch } from './edgeSupports'
import { faceTop, type SlopeFace } from './pitched'
import { circleOf } from './outline'
import { drawnCone, roofPlaneFaces } from './roofGeometry'

/** an edge stops at taller walls along the whole of it only when they leave no more than this of it bare (m) */
const BARE = ON_LINE

/** Taller walls standing along a straight edge end to end, from `from` to `to` metres along it, and how far each does. */
interface TallerRun {
  from: number
  to: number
  walls: Wall[]
  stretches: Stretch[]
}

/** m: walls whose faces lie no further apart than this stop a roof on one line */
const ONE_FACE = 1e-4

/**
 * A run in steps, each as far as its walls' faces toward the roof lie on one line: a thin wall and a thick one end to end
 * stop the roof each at its own face. Where two stand on one stretch, at the one further in. `faceOf`: how far out it lies.
 */
function stepsOf({ from, stretches }: TallerRun, faceOf: (wall: Wall) => number): { from: number; to: number; stop: number; walls: Wall[] }[] {
  const steps: { from: number; to: number; stop: number; walls: Wall[] }[] = []
  const places = [...new Set(stretches.flatMap((one) => [one.from, one.to]))].sort((p, q) => p - q)
  places.slice(1).forEach((to, k) => {
    const [start, last] = [k === 0 ? from : places[k], steps.at(-1)]
    const here = stretches.filter((one) => one.from < to && one.to > start).map(({ wall }) => wall)
    const stop = Math.min(...here.map(faceOf))
    // The gap between two walls that all but meet goes with the first.
    if (last && (!here.length || Math.abs(stop - last.stop) <= ONE_FACE)) {
      last.to = to
      last.stop = Math.min(last.stop, stop)
      last.walls.push(...here.filter((wall) => !last.walls.includes(wall)))
    } else steps.push({ from: start, to, stop, walls: here })
  })
  return steps
}

/** The highest the faces' tops lie over the line from a to b; -Infinity off them. */
function highestAlong(faces: readonly SlopeFace[], a: Vec2, b: Vec2): number {
  const d = { x: b.x - a.x, z: b.z - a.z }
  const ts = [0, 1]
  for (const { polygon } of faces)
    polygon.forEach((p, k) => {
      const q = polygon[(k + 1) % polygon.length]
      const [dp, dq] = [d.x * (p.z - a.z) - d.z * (p.x - a.x), d.x * (q.z - a.z) - d.z * (q.x - a.x)]
      if (dp === dq || dp > 0 === dq > 0) return
      const [x, z] = [p.x + ((q.x - p.x) * dp) / (dp - dq), p.z + ((q.z - p.z) * dp) / (dp - dq)]
      const t = ((x - a.x) * d.x + (z - a.z) * d.z) / (d.x * d.x + d.z * d.z)
      if (t > 0 && t < 1) ts.push(t)
    })
  ts.sort((p, q) => p - q)
  const at = (t: number): Vec2 => ({ x: a.x + d.x * t, z: a.z + d.z * t })
  let highest = -Infinity
  for (let k = 0; k + 1 < ts.length; k++) {
    const middle = at((ts[k] + ts[k + 1]) / 2)
    for (const face of faces) if (pointInPolygon(middle, face.polygon)) highest = Math.max(highest, faceTop(face, at(ts[k])), faceTop(face, at(ts[k + 1])))
  }
  return highest
}

/** The plan direction out of the roof across its edge from a to b. */
const outOf = (a: Vec2, b: Vec2, way: number): Vec2 => {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  return { x: (way * (b.z - a.z)) / length, z: (-way * (b.x - a.x)) / length }
}

/** How far out of an edge from a (its way out `out`) a wall along it has its face toward the roof (inward when negative). */
const faceOf = (wall: Wall, a: Vec2, out: Vec2): number =>
  ((wall.a.x + wall.b.x) / 2 - a.x) * out.x + ((wall.a.z + wall.b.z) / 2 - a.z) * out.z - faceToward(wall, { x: -out.x, z: -out.z })

/**
 * A pitched roof's own level's walls that may rise past it: made taller than their level, standing over the roof's base,
 * and not "up to roof", which ends under it. A roof lowered onto ordinary walls (`baseOffset`) is no lower roof beside them.
 */
const risingOwn = (doc: HouseDoc, roof: RoofShape): Wall[] => {
  const base = levelTop(doc, roof.levelId) + Math.max(0, roof.baseOffset) + REACHES
  return wallsOnLevel(doc, roof.levelId).filter((wall) => !wall.toRoof && topOf(doc, wall) > base)
}

/** Metres above the ground: a wall's top. */
const topOf = (doc: HouseDoc, wall: Wall): number => levelBase(doc, wall.levelId) + wallTop(doc, wall)

/** The taller walls about a pitched roof: every one that may stop it (`walls`), and per edge the runs of them along it. */
function tallerWalls(doc: HouseDoc, roof: RoofShape): { walls: Wall[]; runs: TallerRun[][] } {
  const [above, own] = [wallsAbove(doc, roof.levelId), risingOwn(doc, roof)]
  const walls = [...above, ...own]
  if (!walls.length) return { walls, runs: roof.nodes.map(() => []) }
  const way = Math.sign(signedArea(roof.nodes)) || 1
  // The roof as built with no wall of its own level stopping it, only once such a wall stands along an edge.
  let planes: readonly SlopeFace[] | undefined
  const clears = (wall: Wall, a: Vec2, b: Vec2, from: number, to: number): boolean => {
    planes ??= roofPlaneFaces(roof, levelTop(doc, roof.levelId), facesOf(doc, roof, roof.nodes.map(() => []))) ?? []
    // Along the wall's face toward the roof, where the roof would end.
    const out = outOf(a, b, way)
    const [stop, length] = [faceOf(wall, a, out), Math.hypot(b.x - a.x, b.z - a.z)]
    const at = (s: number): Vec2 => ({ x: a.x + ((b.x - a.x) * s) / length + out.x * stop, z: a.z + ((b.z - a.z) * s) / length + out.z * stop })
    return topOf(doc, wall) > highestAlong(planes, at(from), at(to)) + REACHES
  }
  return {
    walls,
    runs: roof.nodes.map((a, i) => {
      const b = roof.nodes[(i + 1) % roof.nodes.length]
      if ((roof.bulges[i] ?? 0) !== 0) return []
      const runs: TallerRun[] = []
      for (const stretch of stretchesOn(walls, a, b).stretches) {
        const { from, to, wall } = stretch
        if (own.includes(wall) && !clears(wall, a, b, from, to)) continue
        const last = runs.at(-1)
        if (last && from <= last.to + BARE) {
          last.to = Math.max(last.to, to)
          last.walls.push(wall)
          last.stretches.push(stretch)
        } else runs.push({ from, to, walls: [wall], stretches: [stretch] })
      }
      return runs
    }),
  }
}

/** The run that stands along the whole of an edge, if one does. */
const wholeRun = (runs: readonly TallerRun[], a: Vec2, b: Vec2): TallerRun | undefined =>
  runs.find(({ from, to }) => from <= BARE && to >= Math.hypot(b.x - a.x, b.z - a.z) - BARE)

/**
 * v49 (round 2 Q5): per edge of a pitched roof, the taller walls standing along the whole of it, straight edges only;
 * none on an edge they leave any of bare. They take an end piece standing along it (raisedRuns).
 */
export function tallerAlong(doc: HouseDoc, roof: RoofShape): Wall[][] {
  const { runs } = tallerWalls(doc, roof)
  return roof.nodes.map((a, i) => wholeRun(runs[i], a, roof.nodes[(i + 1) % roof.nodes.length])?.walls ?? [])
}

interface AsBuilt {
  walls: (of: readonly Wall[]) => Vec2[][]
  meets: (of: readonly Wall[], run: readonly Wall[]) => Vec2[][]
}

/**
 * The taller walls as built among each other: the pieces an edge stops at (EdgeFace.walls) and those a run ends at. Kept
 * while the walls stay as they are: the roofs are read on every change of the house.
 */
const asBuiltAmong = byList((level: readonly Wall[]): AsBuilt => {
  const joins = wallJoins(asOneLevel(level))
  const endsAt = (wall: Wall, other: Wall) => ([0, 1] as const).filter((end) => [wall.a, wall.b].some((p) => near(end === 0 ? other.a : other.b, p)))
  return {
    /*
     * v49: each wall's footprint, what its joins add past its ends, and what the walls meeting it end to end add past
     * theirs there (the corner square a join gives the other wall).
     */
    walls: (of) => of.flatMap((wall) => [...builtFootprint(wall, joins), ...level.filter((other) => other !== wall).flatMap((other) => endsAt(wall, other).flatMap((end) => pastEnd(other, end, joins)))]),
    // Those outside the `run` that `of` are of; in convex pieces: a curved wall's footprint sample by sample.
    meets: (of, run) =>
      level
        .filter((other) => !run.includes(other) && of.some((wall) => endsAt(wall, other).length))
        .flatMap((other) => {
          const { left, right } = footprintFaces(other)
          return left.slice(1).map((p, k) => [left[k], p, right[k + 1], right[k]])
        }),
  }
})

/**
 * Per edge of a pitched roof (SPEC R2 rule P2), the faces of the wall it is built on. An edge under a wall of the level
 * above keeps half a plain wall each way (checked first, as the flat rule does), so the roof never reaches further into
 * the room above than it did. Otherwise an edge held by walls (`holding`) takes the one whose outward face is furthest
 * out, and that wall's other face. Anything else (no wall, columns only, a wall no longer than its own thickness) keeps
 * half a plain wall: a pitched roof sits on walls, and the flat rule's `edgeSupports` never reaches its builders.
 * v49, v51: and where it stops at taller walls, along the whole of an edge (`stop`) or part of it (`parts`); a cone's cuts.
 */
export function pitchedEdgeFaces(doc: HouseDoc, roof: RoofShape): EdgeFace[] {
  const { walls, runs } = tallerWalls(doc, roof)
  const faces = facesOf(doc, roof, runs, walls)
  const cone = walls.length ? drawnCone(roof, levelTop(doc, roof.levelId), faces) : null
  if (!cone) return faces
  // Those of its own level only where they rise past it.
  const own = new Set(wallsOnLevel(doc, roof.levelId))
  const at = new Map(walls.map((wall) => [wall, coneAtWall(cone, wall, footprintRing(wall))]))
  const reached = walls.filter((wall) => at.get(wall) !== null)
  const met = reached.filter((wall) => !own.has(wall) || topOf(doc, wall) > at.get(wall)! + REACHES)
  if (!met.length) return faces
  // A room closed by walls of its own level alone lies under it where one of them that it reaches is no higher than it
  // stands over the room; how high a wall further off is says nothing.
  const covers = (room: readonly Vec2[], by: readonly Wall[]) =>
    by.every((wall) => own.has(wall)) && Math.min(...reached.filter((wall) => by.includes(wall)).map((wall) => topOf(doc, wall))) <= coneOver(cone, room) + REACHES
  const cuts = coneCuts(cone, circleOf(roof.nodes, roof.bulges)!.radius, met, asBuiltAmong(walls).walls, walls, covers)
  return cuts.length ? faces.map((face, i) => (i === 0 ? { ...face, cuts } : face)) : faces
}

function facesOf(doc: HouseDoc, roof: RoofShape, taller: readonly (readonly TallerRun[])[], level: readonly Wall[] = []): EdgeFace[] {
  const walls = wallsOnLevel(doc, roof.levelId)
  const above = levelAbove(doc, roof.levelId)
  const upstairs = above ? wallsOnLevel(doc, above.id).filter((w) => !walls.includes(w)) : []
  // Only with an edge to stop: the joins of the taller walls, for how far each reaches past its ends.
  const built = taller.some((runs) => runs.length) ? asBuiltAmong(level) : null
  const count = roof.nodes.length
  const way = Math.sign(signedArea(roof.nodes)) || 1
  return roof.nodes.map((a, i): EdgeFace => {
    const b = roof.nodes[(i + 1) % count]
    const bulge = roof.bulges[i] ?? 0
    const plain = { outer: HALF_WALL, inner: HALF_WALL }
    const stopsOf = (run: TallerRun) =>
      stepsOf(run, (wall) => faceOf(wall, a, outOf(a, b, way))).map((step): StopRun => ({ from: step.from, to: step.to, stop: step.stop, walls: built!.walls(step.walls), meets: built!.meets(step.walls, run.walls) }))
    // v49: an edge with taller walls along the whole of it stops at their face. v51: at the furthest out of their faces,
    // and at each as far as it runs; and (SPEC v51 rule 14) along part of it, as far as each run of them goes. As what
    // holds an edge up, a wall no longer than it is thick is none (a corner's square standing past a node).
    const cutAt = (): Pick<EdgeFace, 'stop' | 'walls' | 'parts'> => {
      const whole = wholeRun(taller[i], a, b)
      if (whole && built) {
        const steps = stopsOf(whole)
        return { stop: Math.max(...steps.map(({ stop }) => stop)), walls: built.walls(whole.walls), ...(steps.length > 1 ? { parts: steps } : {}) }
      }
      const parts = taller[i].filter(({ from, to, walls: run }) => to - from > Math.max(...run.map(wallThickness))).flatMap(stopsOf)
      return parts.length ? { parts } : {}
    }
    const cut = cutAt()
    // Walls of the level above that cover half of it or more: half a plain wall, as before v49; its own taller walls hold it up.
    if (covering(upstairs, a, b, bulge).length) return { ...plain, ...cut }
    const under = holding(walls, a, b, bulge)
    if (!under.length) return { ...plain, ...cut }
    const outward = { x: way * (b.z - a.z), z: -way * (b.x - a.x) }
    const inward = { x: -outward.x, z: -outward.z }
    const widest = under.reduce((best, w) => (faceToward(w, outward) > faceToward(best, outward) ? w : best))
    return { outer: faceToward(widest, outward), inner: faceToward(widest, inward), ...cut }
  })
}
