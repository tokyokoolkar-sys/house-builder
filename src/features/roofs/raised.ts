// The "up to roof" walls a roof meets (SPEC v15 rule 19): a roof leaves its end to the wall standing along it.
import { wallReach } from '../../core/wallFaces'
import type { HouseDoc, RoofShape } from '../../core/types'
import type { RaisedRun } from './roofGeometry'

/**
 * The plan lines of the straight "up to roof" walls on the roof's level, with how far each wall's body reaches off
 * its line: what roofGeometry leaves the ends to. A roof traced on the walls' outer corners has its edge a half
 * thickness off the wall's line, and the wall still takes that end.
 */
export function raisedRuns(doc: HouseDoc, roof: Pick<RoofShape, 'levelId'>): RaisedRun[] {
  return Object.values(doc.walls)
    .filter((wall) => wall.toRoof && wall.bulge === 0 && wall.levelId === roof.levelId)
    .map((wall) => [wall.a, wall.b, wallReach(wall)] as const)
}
