// The heights a selected wall can take (v5 tall walls): from its level's wall height up to the
// top of the stack, in tenths of a metre, stopping exactly at every level top on the way.
// v17: and down to LOW_WALL_MIN below it, as a low wall (SPEC v17 rule 8).
import { LOW_WALL_MIN, SLAB_THICKNESS, WALL_HEIGHT_STEP } from '../../core/constants'
import { distance } from '../../core/geometry'
import { bottomOf, levelBase, levelHeight, levelIndex, levelName, levelTop, stackTop, wallTop } from '../../core/levels'
import { WALL_NEEDS_HEIGHT } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcOf } from './arc'
import { raiseWall } from './graph'
import { holesOf } from '../openings/runs'

const SAME = 1e-6
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6

/**
 * The level tops above the wall's own level (by base), in metres from the wall's floor, lowest first. v13: a level
 * starting at a height of its own can reach higher than the one over it, so the tops are sorted, not taken in order.
 */
function stops(doc: HouseDoc, wall: Wall): { levelId: Id; height: number }[] {
  const base = levelBase(doc, wall.levelId)
  return doc.levels
    .slice(levelIndex(doc, wall.levelId) + 1)
    .map(({ id }) => ({ levelId: id, height: tidy(levelTop(doc, id) - base) }))
    .sort((p, q) => p.height - q.height)
}

/** The lowest and highest the wall can be: v17 LOW_WALL_MIN (a low wall), and up to the top of the stack. */
export const heightRange = (doc: HouseDoc, wall: Wall): [min: number, max: number] => [
  Math.min(LOW_WALL_MIN, levelHeight(doc, wall.levelId)),
  tidy(stackTop(doc) - levelBase(doc, wall.levelId)),
]

/**
 * The heights inside a slab: from a level's wall top up to the floor of the level above it (v6), as
 * metres from the wall's floor. A wall ending there would end inside the slab, so the stepper hops over.
 * v13: a level with a base of its own has its slab right under its floor, wherever the level below ends.
 */
function slabZones(doc: HouseDoc, wall: Wall): { from: number; to: number }[] {
  const base = levelBase(doc, wall.levelId)
  return doc.levels.slice(levelIndex(doc, wall.levelId) + 1).map(({ id, base: own }, i, above) => {
    const below = above[i - 1]?.id ?? wall.levelId
    const from = own === undefined ? levelTop(doc, below) : levelBase(doc, id) - SLAB_THICKNESS
    return { from: tidy(from - base), to: tidy(levelBase(doc, id) - base) }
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

/** Tenths of a metre, or hundredths where a drag left it at 0.05: "2.8 m", "2.85 m". */
export const shownHeight = (metres: number): string =>
  `${Math.abs(metres * 10 - Math.round(metres * 10)) < 1e-6 ? metres.toFixed(1) : metres.toFixed(2)} m`

/** The height as the card shows it. */
export function heightText(doc: HouseDoc, wall: Wall): string {
  const top = wallTop(doc, wall)
  const metres = shownHeight(top)
  const own = levelHeight(doc, wall.levelId)
  if (top < own - SAME) return `Low · ${metres}`
  if (top <= own + SAME) return `Level · ${metres}`
  const stop = stopAt(doc, wall, top)
  return stop ? `${levelName(doc, stop.levelId)} top · ${metres}` : metres
}

/** v57 (SPEC v57 rule 14): "Upstairs top, 5.7 m" on the top of a storey above, which a wall let go there is tied to; null anywhere else. */
export function stopText(doc: HouseDoc, wall: Wall, height: number): string | null {
  const stop = stopAt(doc, wall, height)
  return stop ? `${levelName(doc, stop.levelId)} top, ${shownHeight(height)}` : null
}

/** The fields that stand for a height: v17 `low` under the level's own, none at it, the level on a stop, else metres. */
function fieldsFor(doc: HouseDoc, wall: Wall, height: number): Pick<Wall, 'height' | 'heightTo' | 'low'> {
  const [min, max] = heightRange(doc, wall)
  const own = levelHeight(doc, wall.levelId)
  const held = tidy(Math.min(max, Math.max(min, height)))
  if (held < own - SAME) return { low: held }
  if (held <= own + SAME) return {}
  const stop = stopAt(doc, wall, held)
  return stop ? { heightTo: stop.levelId } : { height: held }
}

/**
 * Why the wall cannot be this tall for its own openings, as a toast says it, or null when it can. `top` is from the
 * wall's level's floor. v24 (SPEC H10): so are the openings' heads, counted up from the wall's bottom (v13 rule 11), and
 * a top at or below the bottom is no wall at all.
 */
export function heightProblem(doc: HouseDoc, wall: Wall, top: number): string | null {
  const bottom = bottomOf(wall)
  if (top <= bottom + SAME) return WALL_NEEDS_HEIGHT
  // v44 (SPEC v44 F2, F7): every opening it cuts, a neighbour's or a lower storey's part of one too, in its own frame.
  const heads = holesOf(doc, wall.id).map((opening) => ({ opening, reach: tidy(bottom + opening.sill + opening.height) }))
  const highest = heads.reduce<{ opening: Opening; reach: number } | null>((best, head) => (!best || head.reach > best.reach ? head : best), null)
  if (!highest || highest.reach <= top + SAME) return null
  const metres = highest.reach.toFixed(1)
  // v17: lowered under its level's top, the toast names the opening in the way (SPEC v17 rule 8).
  if (top < levelHeight(doc, wall.levelId) - SAME) return `${OPENING_NAMES[highest.opening.fill]} reaches ${metres} m; lower it first`
  return `An opening reaches ${metres} m; lower it first`
}

/** How a toast names an opening by what fills it. */
const OPENING_NAMES: Record<Opening['fill'], string> = { door: 'A door', doubleDoor: 'A double door', glass: 'A window', none: 'An opening' }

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
      if (run.has(next.id) || !oneCurve(wall, next) || next.height !== start.height || next.heightTo !== start.heightTo || next.low !== start.low) continue
      run.set(next.id, next)
      queue.push(next)
    }
  }
  return [...run.values()]
}

/** What giving the wall this height would do: the house after it, a reason it cannot, or null when nothing changes. */
function planWallHeight(doc: HouseDoc, id: Id, height: number): { doc: HouseDoc } | { error: string } | null {
  const wall = doc.walls[id]
  if (!wall) return null
  const fields = fieldsFor(doc, wall, height)
  if (fields.height === wall.height && fields.heightTo === wall.heightTo && fields.low === wall.low) return null
  let next = doc
  for (const piece of wallRun(doc, id)) {
    const problem = heightProblem(doc, piece, wallTop(doc, { ...piece, height: fields.height, heightTo: fields.heightTo, low: fields.low }))
    if (problem) return { error: problem }
    const result = raiseWall(next, piece.id, fields)
    if ('error' in result) return { error: result.error }
    if ('doc' in result) next = result.doc
  }
  return next === doc ? null : { doc: next }
}

/** Why the wall (with its run) cannot be this tall, as a toast says it, or null when it can. For a drag's preview. */
export function wallHeightProblem(doc: HouseDoc, id: Id, height: number): string | null {
  const plan = planWallHeight(doc, id, height)
  return plan && 'error' in plan ? plan.error : null
}

/**
 * Gives the wall (with the rest of its run) this height: one commit, or none when nothing changes
 * or a rule refuses it. Rising into a level splits walls there as drawing would (raiseWall).
 */
export function setWallHeight(id: Id, height: number): void {
  const { doc, commit } = useHouse.getState()
  const plan = planWallHeight(doc, id, height)
  if (!plan) return
  if ('error' in plan) return useUI.getState().toast(plan.error)
  commit('Wall height', (draft) => {
    draft.walls = plan.doc.walls
    draft.openings = plan.doc.openings
    draft.shapes = plan.doc.shapes
    // v13: a split member wall stays in its repeat.
    draft.repeats = plan.doc.repeats
  })
}
