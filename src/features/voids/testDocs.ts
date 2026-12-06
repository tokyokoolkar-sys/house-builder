// Hand-built documents for this folder's tests.
import { emptyDoc } from '../../core/doc'
import { signedArea } from '../../core/geometry'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { slabOutline } from '../floors/slab'

export const at = (x: number, z: number): Vec2 => ({ x, z })

export const rect = (x1: number, z1: number, x2: number, z2: number): Vec2[] => [at(x1, z1), at(x2, z1), at(x2, z2), at(x1, z2)]

/** A 6 × 4 m room, its walls' centre lines at x = ±3 and z = ±2. */
export const ROOM = rect(-3, -2, 3, 2)

/** The floor of that room's slab, which reaches the outer wall faces. */
export const ROOM_AREA = Math.abs(signedArea(slabOutline(ROOM)))

export function addWall(doc: HouseDoc, id: Id, levelId: Id, a: Vec2, b: Vec2): HouseDoc {
  doc.walls[id] = {
    id,
    levelId,
    a,
    b,
    bulge: 0,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }
  return doc
}

/** A 3 m ground and a 3 m level above ('l1'), each with the same room. */
export function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'l1', height: 3 },
  ]
  for (const levelId of ['ground', 'l1']) {
    ROOM.forEach((a, i) => addWall(doc, `${levelId}-${i}`, levelId, a, ROOM[(i + 1) % ROOM.length]))
  }
  return doc
}
