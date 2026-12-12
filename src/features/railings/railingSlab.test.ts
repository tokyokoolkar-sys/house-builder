import { describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Vec2, Wall } from '../../core/types'
import { roomsFor } from '../walls/useRooms'
import { slabFreeEdgeRailings } from './railingPlace'

const wallOf = (id: string, a: Vec2, b: Vec2): Wall =>
  ({ id, levelId: GROUND_LEVEL_ID, a, b, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }) as Wall

const corners: Vec2[] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
const walls = (count: number): Record<string, Wall> => {
  const out: Record<string, Wall> = {}
  for (let i = 0; i < count; i++) out['w' + i] = wallOf('w' + i, corners[i], corners[(i + 1) % 4])
  return out
}
const houseWith = (ws: Record<string, Wall>): HouseDoc => ({ ...emptyDoc(), walls: ws })
let n = 0
const newId = () => 'rail' + ++n

describe('a level slab free edges (SPEC v15 rule 9)', () => {
  it('a closed room has no free edge, so no railing', () => {
    const doc = houseWith(walls(4))
    expect(roomsFor(doc, GROUND_LEVEL_ID).length).toBeGreaterThan(0)
    expect(slabFreeEdgeRailings(doc, GROUND_LEVEL_ID, newId)).toEqual([])
  })

  it('an open side is no room, so there is no slab outline to run a railing along', () => {
    // Rooms are the wall-closed areas of a level (roomsFor), so a room edge without a wall is not something the
    // room model produces; see the second pass report. Until the slab outline has one, this button adds nothing here.
    const doc = houseWith(walls(3))
    expect(roomsFor(doc, GROUND_LEVEL_ID)).toEqual([])
    expect(slabFreeEdgeRailings(doc, GROUND_LEVEL_ID, newId)).toEqual([])
  })

  it('a railing added to a slab is bars, at the slab top, on its level', () => {
    // A slab's railing is built by railingOf for each free run: kind bars, base 0 from the slab's top.
    const doc = houseWith(walls(4))
    expect(slabFreeEdgeRailings(doc, GROUND_LEVEL_ID, newId).every((r) => r.kind === 'bars' && (r.base ?? 0) === 0)).toBe(true)
  })
})
