// v56 (SPEC v56 rule 6): the stretches of wall that openings going on through more than one storey take up, on the plan and up:
// nothing of another wall or of a slab stands there. Pure, worked out once per document's reading (runs.ts).
import { SLAB_THICKNESS } from '../../core/constants'
import { bottomOf, levelBase, levelIndex, wallRisesInto, wallTop } from '../../core/levels'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, leftNormalAt, pointAt, subBulge } from '../walls/arc'
import { alongStations } from '../walls/wallMath'
import { carriersOn, standingOf } from './runs'

/** One such opening. */
export interface ThroughWindow {
  opening: Id
  /** the walls that carry it: these are never cut for it */
  walls: ReadonlySet<Id>
  /** its bottom and top, metres above the lot */
  low: number
  high: number
  /** the body of its walls along it, from face to face: four corners a piece (a curved wall's in as many as it is drawn in), the two on the left face first */
  body: readonly (readonly [Vec2, Vec2, Vec2, Vec2])[]
}

const found = new WeakMap<object, readonly ThroughWindow[]>()

/** The body of a wall from one place along it to another, from `past` beyond one face to as far beyond the other, as ThroughWindow's. */
export function bodyAlong(wall: Wall, from: number, to: number, past = 0): [Vec2, Vec2, Vec2, Vec2][] {
  const sides = wallSides(wall)
  const [left, right] = [sides.left + past, sides.right + past]
  // Each point by the normal there, as the wall's own pieces are, so that a curved one's meet with nothing left between them.
  const across = alongStations(wall, from, to).map((s) => {
    const [p, n] = [pointAt(wall, s), leftNormalAt(wall, s)]
    return { left: { x: p.x + n.x * left, z: p.z + n.z * left }, right: { x: p.x - n.x * right, z: p.z - n.z * right } }
  })
  return across.slice(1).map((b, i) => [across[i].left, b.left, b.right, across[i].right])
}

/** Every opening that goes on through more than one storey, up its walls through a floor or on a wall rising past one. */
export function throughWindows(doc: HouseDoc): readonly ThroughWindow[] {
  // The carriers are the same object while every wall, opening, level and roof is.
  const reading = carriersOn(doc)
  const known = found.get(reading)
  if (known) return known
  const bases = new Map(doc.levels.map(({ id }) => [id, levelBase(doc, id)]))
  const past = (low: number, high: number, id: Id) => low < bases.get(id)! - SLAB_THICKNESS + 1e-6 && high > bases.get(id)! + 1e-6
  const all = Object.values(doc.openings).flatMap((opening): ThroughWindow[] => {
    const own = doc.walls[opening.wallId]
    if (!own) return []
    const low = bases.get(own.levelId)! + bottomOf(own) + opening.sill
    // Most openings end under the floor above whatever carries them, and are asked no more: this runs at every change of a wall.
    if (!doc.levels.some(({ id }) => past(low, low + opening.height, id))) return []
    const { carriers } = standingOf(doc, opening)
    const floors = doc.levels.slice(levelIndex(doc, own.levelId) + 1).filter((level) => wallRisesInto(doc, own, level.id) || carriers.some((c) => c.storey > 0 && c.wall.levelId === level.id))
    const top = Math.max(...carriers.map(({ wall }) => levelBase(doc, wall.levelId) + wallTop(doc, wall)))
    const high = Math.min(low + opening.height, top)
    if (!floors.some(({ id }) => past(low, high, id))) return []
    const body = carriers
      .filter((c) => c.storey === 0)
      .flatMap(({ wall, from, to }) => bodyAlong(wall, Math.max(0, from), Math.min(arcLength(wall), to)))
    return [{ opening: opening.id, walls: new Set(carriers.map((c) => c.wall.id)), low, high, body }]
  })
  found.set(reading, all)
  return all
}

/** The openings that go on through this level's floor, its slabs' whole thickness. */
export function windowsThroughFloor(doc: HouseDoc, levelId: Id): readonly ThroughWindow[] {
  if (levelIndex(doc, levelId) < 1) return []
  const floor = levelBase(doc, levelId)
  return throughWindows(doc).filter(({ low, high }) => low < floor - SLAB_THICKNESS + 1e-6 && high > floor + 1e-6)
}

/**
 * The stretches of the walls rising into this level that an opening of their own takes up through its floor, each as a
 * wall of its own: what runs.ts throughPieces is for an opening on a wall of each storey.
 */
export const tallWindowPieces = (doc: HouseDoc, levelId: Id): Wall[] =>
  windowsThroughFloor(doc, levelId).flatMap(({ opening }) =>
    standingOf(doc, doc.openings[opening])
      .carriers.filter(({ wall }) => wallRisesInto(doc, wall, levelId))
      .map(({ wall, from, to }) => ({ ...wall, id: `${wall.id}:${opening}`, a: pointAt(wall, from), b: pointAt(wall, to), bulge: subBulge(wall, from, to) })),
  )
