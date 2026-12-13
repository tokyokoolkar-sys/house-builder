// v24 (SPEC 24c): the three-level Optical Glass House trial with its street screen hung: level 2 3.9 m tall, the ground
// wall on x = 11.45 raised to a 2.3 m bottom and up to level 2's top, the walls on that line on the two levels above and
// the door in it taken out. For tests only.
import { parseDoc } from '../../core/save'
import type { HouseDoc, Wall } from '../../core/types'
import trialText from './fixtures/ogh-trial-3levels.json?raw'

export const SCREEN_X = 11.45
const onScreenLine = (wall: Wall) => Math.abs(wall.a.x - SCREEN_X) < 1e-6 && Math.abs(wall.b.x - SCREEN_X) < 1e-6

/** The trial as saved: the screen line a plain wall on each level, with a door on the ground. */
export function trialHouse(): HouseDoc {
  const doc = parseDoc(trialText)
  if (doc instanceof Error) throw doc
  return doc
}

/** The ground wall on the screen line. */
export const screenOf = (doc: HouseDoc): Wall => Object.values(doc.walls).find((wall) => wall.levelId === 'ground' && onScreenLine(wall))!

/** The trial with the screen hung (base 2.3, heightTo the top level), as the brief applies it. */
export function screenHouse(): HouseDoc {
  const doc = trialHouse()
  doc.levels = doc.levels.map((level) => (level.id === 'level-2' ? { ...level, height: 3.9 } : level))
  const screen = screenOf(doc)
  for (const wall of Object.values(doc.walls)) if (wall.levelId !== 'ground' && onScreenLine(wall)) delete doc.walls[wall.id]
  for (const opening of Object.values(doc.openings)) if (opening.wallId === screen.id) delete doc.openings[opening.id]
  screen.base = 2.3
  screen.heightTo = 'level-2'
  return doc
}
