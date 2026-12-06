// The heights a selected wall can take (v5 tall walls): from its level's wall height up to the
// top of the stack, in tenths of a metre, stopping exactly at every level top on the way.
import { WALL_HEIGHT_STEP } from '../../core/constants'
import { distance } from '../../core/geometry'
import { levelBase, levelHeight, levelIndex, levelName, levelTop, stackTop, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcOf } from './arc'
import { raiseWall } from './graph'

const SAME = 1e-6
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/** The level tops above the wall's own level, in metres from the wall's floor, lowest first. */
function stops(doc: HouseDoc, wall: Wall): { levelId: Id; height: number }[] {
  const base = levelBase(doc, wall.levelId)
  return doc.levels
    .slice(levelIndex(doc, wall.levelId) + 1)
    .map(({ id }) => ({ levelId: id, height: tidy(levelTop(doc, id) - base) }))
}

/** The lowest and highest the wall can be: its level's wall height, and up to the top of the stack. */
export const heightRange = (doc: HouseDoc, wall: Wall): [min: number, max: number] => [
  levelHeight(doc, wall.levelId),
  tidy(stackTop(doc) - levelBase(doc, wall.levelId)),
]

/**
 * The heights inside a slab: from a level's wall top up to the floor of the level above it (v6), as
 * metres from the wall's floor. A wall ending there would end inside the slab, so the stepper hops over.
 */
function slabZones(doc: HouseDoc, wall: Wall): { from: number; to: number }[] {
  const base = levelBase(doc, wall.levelId)
  return doc.levels.slice(levelIndex(doc, wall.levelId) + 1).map(({ id }, i, above) => {
    const below = above[i - 1]?.id ?? wall.levelId
    return { from: tidy(levelTop(doc, below) - base), to: tidy(levelBase(doc, id) - base) }
  })
}

/** One press of the stepper: a tenth up or down, held back at a level top it would pass, and never ending in a slab. */
export function steppedHeight(doc: HouseDoc, wall: Wall, direction: 1 | -1): number {
  const now = wallTop(doc, wall)
  const [min, max] = heightRange(doc, wall)
  let next = tidy(now + direction * WALL_HEIGHT_STEP)
  const zone = slabZones(doc, wall).find(({ from, to }) => next > from + SAME && next <= to + SAME)
  if (zone) next = direction > 0 ? tidy(zone.to + WALL_HEIGHT_STEP) : zone.from
  const passed = stops(doc, wall).filter(
    ({ height }) => (height - now) * direction > SAME && (next - height) * direction > -SAME,
  )
  const stop = direction > 0 ? passed[0] : passed.at(-1)
  return Math.min(max, Math.max(min, stop?.height ?? next))
}

const stopAt = (doc: HouseDoc, wall: Wall, height: number) =>
  stops(doc, wall).find((stop) => Math.abs(stop.height - height) <= SAME)

/** The height as the card shows it. */
export function heightText(doc: HouseDoc, wall: Wall): string {
  const top = wallTop(doc, wall)
  const metres = `${top.toFixed(1)} m`
  if (top <= levelHeight(doc, wall.levelId) + SAME) return `Level · ${metres}`
  const stop = stopAt(doc, wall, top)
  return stop ? `${levelName(doc, stop.levelId)} top · ${metres}` : metres
}

/** The tall fields that stand for a height: none at the level's own, the level on a stop, else metres. */
function fieldsFor(doc: HouseDoc, wall: Wall, height: number): Pick<Wall, 'height' | 'heightTo'> {
  const [min, max] = heightRange(doc, wall)
  const held = tidy(Math.min(max, Math.max(min, height)))
  if (held <= min + SAME) return {}
  const stop = stopAt(doc, wall, held)
  return stop ? { heightTo: stop.levelId } : { height: held }
}

/** Why the wall cannot be this tall for its own openings, as a toast says it, or null when it can. */
function heightProblem(doc: HouseDoc, wall: Wall, top: number): string | null {
  const reach = Math.max(
    0,
    ...Object.values(doc.openings)
      .filter((opening) => opening.wallId === wall.id)
      .map((opening) => tidy(opening.sill + opening.height)),
  )
  return reach > top + SAME ? `An opening reaches ${reach.toFixed(1)} m; lower it first` : null
}

const sameEnd = (p: Vec2, q: Vec2) => Math.abs(p.x - q.x) <= SAME && Math.abs(p.z - q.z) <= SAME

/** True when two walls lie on one line, or on one circle. */
function oneCurve(p: Wall, q: Wall): boolean {
  const [r, s] = [arcOf(p), arcOf(q)]
  if (!r || !s) {
    if (r || s) return false
    const cross = (p.b.x - p.a.x) * (q.b.z - q.a.z) - (p.b.z - p.a.z) * (q.b.x - q.a.x)
    return Math.abs(cross) <= 1e-6 * distance(p.a, p.b) * distance(q.a, q.b)
  }
  return distance(r.center, s.center) <= 1e-4 && Math.abs(r.radius - s.radius) <= 1e-4
}

/**
 * The wall and the pieces it is one with: same level, same tall fields, end to end on one line or
 * circle, joined where a wall of a level above ends and no other wall of their own level does.
 * Rising into a level splits a wall there (raiseWall, insertWalls); its height goes with the whole
 * run, also after it was lowered again. Walls drawn end to end with nothing above the joint stay apart.
 */
export function wallRun(doc: HouseDoc, id: Id): Wall[] {
  const start = doc.walls[id]
  if (!start) return []
  const level = levelIndex(doc, start.levelId)
  const own = Object.values(doc.walls).filter((wall) => wall.levelId === start.levelId)
  const above = Object.values(doc.walls).filter((wall) => levelIndex(doc, wall.levelId) > level)
  const ends = (walls: readonly Wall[], p: Vec2) => walls.filter((wall) => sameEnd(wall.a, p) || sameEnd(wall.b, p))
  const run = new Map([[start.id, start]])
  const queue = [start]
  for (let wall = queue.pop(); wall; wall = queue.pop()) {
    for (const p of [wall.a, wall.b]) {
      const meeting = ends(own, p)
      if (meeting.length !== 2 || ends(above, p).length === 0) continue
      const next = meeting.find((other) => other.id !== wall.id)!
      if (run.has(next.id) || !oneCurve(wall, next) || next.height !== start.height || next.heightTo !== start.heightTo) continue
      run.set(next.id, next)
      queue.push(next)
    }
  }
  return [...run.values()]
}

/**
 * Gives the wall (with the rest of its run) this height: one commit, or none when nothing changes
 * or a rule refuses it. Rising into a level splits walls there as drawing would (raiseWall).
 */
export function setWallHeight(id: Id, height: number): void {
  const { doc, commit } = useHouse.getState()
  const { toast } = useUI.getState()
  const wall = doc.walls[id]
  if (!wall) return
  const fields = fieldsFor(doc, wall, height)
  if (fields.height === wall.height && fields.heightTo === wall.heightTo) return
  let next = doc
  for (const piece of wallRun(doc, id)) {
    const problem = heightProblem(doc, piece, wallTop(doc, { ...piece, height: fields.height, heightTo: fields.heightTo }))
    if (problem) return toast(problem)
    const result = raiseWall(next, piece.id, fields)
    if ('error' in result) return toast(result.error)
    if ('doc' in result) next = result.doc
  }
  if (next === doc) return
  commit('Wall height', (draft) => {
    draft.walls = next.walls
    draft.openings = next.openings
  })
}
