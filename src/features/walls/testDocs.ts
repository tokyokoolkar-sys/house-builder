// Hand-built documents for this folder's tests.
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Id, OpeningKind, Vec2, Wall } from '../../core/types'

export const at = (x: number, z: number): Vec2 => ({ x, z })

/** x1, z1, x2, z2 */
export type Ends = [number, number, number, number]

export const wall = (id: Id, [x1, z1, x2, z2]: Ends): Wall => ({
  id,
  a: at(x1, z1),
  b: at(x2, z2),
  bulge: 0,
  paint: { left: 'chalk', right: 'chalk' },
})

export function docWith(walls: Record<Id, Ends>): HouseDoc {
  const doc = emptyDoc()
  for (const [id, ends] of Object.entries(walls)) doc.walls[id] = wall(id, ends)
  return doc
}

export function addOpening(doc: HouseDoc, id: Id, wallId: Id, offset: number, kind: OpeningKind = 'door'): HouseDoc {
  doc.openings[id] = { id, wallId, kind, offset, flip: false }
  return doc
}
