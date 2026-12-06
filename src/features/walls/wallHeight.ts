// The heights a selected wall can take (v5 tall walls): from its level's wall height up to the
// top of the stack, in tenths of a metre, stopping exactly at every level top on the way.
import { WALL_HEIGHT_STEP } from '../../core/constants'
import { levelBase, levelHeight, levelIndex, levelName, levelTop, stackTop, wallRisesInto, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { liesAlong } from './graph'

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

/** One press of the stepper: a tenth up or down, held back at a level top it would pass. */
export function steppedHeight(doc: HouseDoc, wall: Wall, direction: 1 | -1): number {
  const now = wallTop(doc, wall)
  const [min, max] = heightRange(doc, wall)
  const next = tidy(now + direction * WALL_HEIGHT_STEP)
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

/** Why the wall cannot be this tall, as a toast says it, or null when it can. */
function heightProblem(doc: HouseDoc, wall: Wall, changed: Wall): string | null {
  const top = wallTop(doc, changed)
  const reach = Math.max(
    0,
    ...Object.values(doc.openings)
      .filter((opening) => opening.wallId === wall.id)
      .map((opening) => tidy(opening.sill + opening.height)),
  )
  if (reach > top + SAME) return `An opening reaches ${reach.toFixed(1)} m; lower it first`
  // Rising into a level must not swallow a wall that already stands on the same line there.
  const covered = Object.values(doc.walls).filter(
    (other) => wallRisesInto(doc, changed, other.levelId) && !wallRisesInto(doc, wall, other.levelId),
  )
  return liesAlong(wall, covered) ? 'A wall upstairs already stands here; delete it first' : null
}

/** Gives the wall this height: one commit, or none when nothing changes or a rule refuses it. */
export function setWallHeight(id: Id, height: number): void {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[id]
  if (!wall) return
  const fields = fieldsFor(doc, wall, height)
  if (fields.height === wall.height && fields.heightTo === wall.heightTo) return
  const changed = { ...wall, height: fields.height, heightTo: fields.heightTo }
  const problem = heightProblem(doc, wall, changed)
  if (problem) return useUI.getState().toast(problem)
  commit('Wall height', (draft) => {
    const edited = draft.walls[id]
    delete edited.height
    delete edited.heightTo
    Object.assign(edited, fields)
  })
}
