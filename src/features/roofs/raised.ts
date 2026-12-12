// The "up to roof" walls a roof meets (SPEC v15 rule 19): a roof leaves its end to the wall standing along it.
import type { HouseDoc, RoofShape } from '../../core/types'
import type { RaisedRun } from './roofGeometry'

/** The plan lines of the straight "up to roof" walls on the roof's level: what roofGeometry leaves the ends to. */
export function raisedRuns(doc: HouseDoc, roof: Pick<RoofShape, 'levelId'>): RaisedRun[] {
  return Object.values(doc.walls)
    .filter((wall) => wall.toRoof && wall.bulge === 0 && wall.levelId === roof.levelId)
    .map((wall) => [wall.a, wall.b] as const)
}
