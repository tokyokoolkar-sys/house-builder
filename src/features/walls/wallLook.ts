// v57 (SPEC v57 rules 9 and 10): which picture a wall that stands has, and what "Change this wall" makes of it. Curve is a way to draw one
// and no look of its own: one that stands is bent at its handle.
import type { Ids } from '../../core/editEach'
import { bottomOf, levelHeight } from '../../core/levels'
import type { HouseDoc, Id, Wall } from '../../core/types'
import { LOW_WALL_HEIGHT, type WallLook } from '../bar/partPictures'
import { setWallHeight, wallHeightProblem } from './wallHeight'

export type StandingLook = Exclude<WallLook, 'curve'>

const TOO_HIGH_UP = 'It stands too high up for a low wall'

/** Its height then: its storey's, or a low wall's over what it stands on; or why it has no room for that. */
const heightFor = (look: StandingLook) => (wall: Wall, doc: HouseDoc): number | string => {
  const level = levelHeight(doc, wall.levelId)
  if (look === 'wall') return level
  const top = bottomOf(wall) + LOW_WALL_HEIGHT
  return top < level ? top : TOO_HIGH_UP
}

export const lookOfWall = (doc: HouseDoc, id: Id): StandingLook | null => (Object.hasOwn(doc.walls, id) ? (doc.walls[id].low === undefined ? 'wall' : 'low') : null)

export const setWallLook = (ids: Ids, look: StandingLook): void => setWallHeight(ids, heightFor(look))

/** Why it cannot have that picture where it stands, or null when it can. */
export const lookProblem = (doc: HouseDoc, id: Id, look: StandingLook): string | null => wallHeightProblem(doc, id, heightFor(look))
