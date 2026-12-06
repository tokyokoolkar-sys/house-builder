// Hand-built documents for this folder's tests.
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Id, OpeningPreset, Vec2, Wall } from '../../core/types'

export const at = (x: number, z: number): Vec2 => ({ x, z })

/** x1, z1, x2, z2 */
export type Ends = [number, number, number, number]

export const wall = (id: Id, [x1, z1, x2, z2]: Ends): Wall => ({
  id,
  levelId: 'ground',
  a: at(x1, z1),
  b: at(x2, z2),
  bulge: 0,
  finish: {
    left: { kind: 'plaster', color: 'chalk' },
    right: { kind: 'plaster', color: 'chalk' },
  },
})

export function docWith(walls: Record<Id, Ends>): HouseDoc {
  const doc = emptyDoc()
  for (const [id, ends] of Object.entries(walls)) doc.walls[id] = wall(id, ends)
  return doc
}

export function addOpening(
  doc: HouseDoc,
  id: Id,
  wallId: Id,
  offset: number,
  preset: OpeningPreset = 'door',
): HouseDoc {
  doc.openings[id] = {
    id,
    wallId,
    offset,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS[preset]),
  }
  return doc
}
