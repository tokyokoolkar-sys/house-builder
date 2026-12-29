// The heights a selected wall can take (v5 tall walls): from its level's wall height up to the
// top of the stack, in tenths of a metre, stopping exactly at every level top on the way.
// v17: and down to LOW_WALL_MIN below it, as a low wall (SPEC v17 rule 8).
import { LOW_WALL_MIN } from '../../core/constants'
import { distance } from '../../core/geometry'
import { bottomOf, levelBase, levelHeight, levelIndex, levelName, levelTop, stackTop, wallTop } from '../../core/levels'
import { WALL_NEEDS_HEIGHT } from '../../core/standing'
import { listOf, reasonOf, refusedText, type Ids } from '../../core/editEach'
import { isLocked } from '../../core/lockFlags'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcOf } from './arc'
import { edited, raisedWall, raiseWall } from './graph'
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

const stopAt = (doc: HouseDoc, wall: Wall, height: number) =>
  stops(doc, wall).find((stop) => Math.abs(stop.height - height) <= SAME)

/** Tenths of a metre, or hundredths where a drag left it at 0.05: "2.8 m", "2.85 m". */
const shownHeight = (metres: number): string =>
  `${Math.abs(metres * 10 - Math.round(metres * 10)) < 1e-6 ? metres.toFixed(1) : metres.toFixed(2)} m`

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

const LOCKED_PIECE = 'Another part of this wall is locked'

/** What the wall is to be, in metres from its level's floor, asked of the house as it is by then; or why it cannot. */
type HeightOf = (wall: Wall, doc: HouseDoc) => number | string

/**
 * The house after the wall and the rest of its run have that height, a reason they cannot, or null when nothing changes. `was` is the
 * house before any wall changed: a wall still as it was there has its openings there, and that house is read already.
 */
function withWallHeight(doc: HouseDoc, was: HouseDoc, wall: Wall, run: readonly Wall[], heightOf: HeightOf, raise: typeof raiseWall): HouseDoc | string | null {
  const height = heightOf(wall, doc)
  if (typeof height === 'string') return height
  const fields = fieldsFor(doc, wall, height)
  if (fields.height === wall.height && fields.heightTo === wall.heightTo && fields.low === wall.low) return null
  // v57: the run is one wall for its height, and what is locked of it stays as it is, so all of it does.
  if (run.some((piece) => piece.id !== wall.id && isLocked(doc, 'wall', piece))) return LOCKED_PIECE
  let next = doc
  for (const piece of run) {
    const problem = heightProblem(was.walls[piece.id] === piece ? was : doc, piece, wallTop(doc, { ...piece, height: fields.height, heightTo: fields.heightTo, low: fields.low }))
    if (problem) return problem
    const result = raise(next, piece.id, fields)
    if ('error' in result) return result.error
    if ('doc' in result) next = result.doc
  }
  return next === doc ? null : next
}

interface Plan {
  doc: HouseDoc
  /** a reason for each wall that stays as it was */
  refused: Map<Id, string>
}

/** Those walls given their heights in turn, each run once, by `raise`; as far as the first refused where that is all one asks. */
function inTurn(doc: HouseDoc, ids: readonly Id[], heightOf: HeightOf, raise: typeof raiseWall, toFirst = false): Plan {
  const plan: Plan = { doc, refused: new Map() }
  const done = new Set<Id>()
  for (const id of ids) {
    if (done.has(id) || !Object.hasOwn(plan.doc.walls, id)) continue
    const run = wallRun(plan.doc, id)
    for (const piece of run) done.add(piece.id)
    const next = withWallHeight(plan.doc, doc, plan.doc.walls[id], run, heightOf, raise)
    if (typeof next === 'string') run.forEach(({ id: piece }) => ids.includes(piece) && plan.refused.set(piece, next))
    else if (next) plan.doc = next
    if (toFirst && plan.refused.size > 0) break
  }
  return plan
}

/**
 * The same with the house looked over once, after them all: that takes longest, and a storey of walls held by one arrow is asked at
 * every step. `problem`: what is wrong then.
 */
function atOnce(doc: HouseDoc, ids: readonly Id[], heightOf: HeightOf, toFirst = false): Plan & { problem: string | null } {
  const plan = inTurn(doc, ids, heightOf, raisedWall, toFirst)
  if (plan.doc === doc || (toFirst && plan.refused.size > 0)) return { ...plan, problem: null }
  const all = edited(doc, plan.doc)
  return { ...plan, problem: 'error' in all ? all.error : null }
}

/**
 * Why the walls (each with its run) cannot all be this tall, as a toast says it, or null when they can. For a drag's preview: the last is
 * asked first and then the others in turn as far as one that cannot, which is whose reason is given (SPEC v57 rule 26, reasonOf).
 */
export function wallHeightProblem(doc: HouseDoc, ids: Ids, height: HeightOf | number): string | null {
  const all = listOf(ids)
  const { refused, problem } = atOnce(doc, [...all.slice(-1), ...all.slice(0, -1)], typeof height === 'function' ? height : () => height, true)
  const [reason = problem] = refused.values()
  return reason
}

/**
 * Gives the walls (each with the rest of its run) this height, or v57 what it is worked out to be for each: one commit, or none when
 * nothing changes; what a rule refuses stays as it was, and one toast says why. Rising into a level splits walls there as drawing
 * would (raiseWall).
 */
export function setWallHeight(ids: Ids, height: HeightOf | number): void {
  const { doc, commit } = useHouse.getState()
  const all = listOf(ids)
  const heightOf = typeof height === 'function' ? height : () => height
  const together = atOnce(doc, all, heightOf)
  // Only where they cannot all be is each looked over by itself, to know which.
  const plan = together.problem === null ? together : inTurn(doc, all, heightOf, raiseWall)
  if (plan.doc !== doc)
    commit('Wall height', (draft) => {
      draft.walls = plan.doc.walls
      draft.openings = plan.doc.openings
      draft.shapes = plan.doc.shapes
      // v13: a split member wall stays in its repeat.
      draft.repeats = plan.doc.repeats
    })
  if (plan.refused.size > 0) useUI.getState().toast(refusedText([...plan.refused.values()], all.length, reasonOf(plan.refused, all)))
}
