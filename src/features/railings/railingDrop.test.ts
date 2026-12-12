import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { addFreeEdgeRailings, NO_DROP } from './railingEdit'
import { freeEdgeRailings, RAILING_DROP_MIN } from './railingPlace'

const square = (size: number): Vec2[] => [{ x: 0, z: 0 }, { x: size, z: 0 }, { x: size, z: size }, { x: 0, z: size }]

function platform(height: number, nodes = square(4)): FloorShape {
  return { id: 'f', levelId: GROUND_LEVEL_ID, nodes, finish: { kind: 'oak', color: 'chalk' }, height, sideFinish: { kind: 'plaster', color: 'chalk' } } as FloorShape
}

const wallAlong = (id: string, a: Vec2, b: Vec2): Wall =>
  ({ id, levelId: GROUND_LEVEL_ID, a, b, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }) as Wall

const houseWith = (floor: FloorShape, extra: Partial<HouseDoc> = {}): HouseDoc => ({ ...emptyDoc(), floors: { f: floor }, ...extra })

beforeEach(() => {
  useUI.setState({ toasts: [] })
})

describe('railings go only where the drop is more than 0.6 m (SPEC v15 rule 9)', () => {
  it('the drop limit is 0.6 m, kept with the railing code', () => {
    expect(RAILING_DROP_MIN).toBe(0.6)
  })

  it('a 5 cm porch platform gets no railing, and the button says why', () => {
    const doc = houseWith(platform(0.05))
    expect(freeEdgeRailings(doc, { kind: 'floor', id: 'f' }, () => 'new')).toEqual([])
    useHouse.getState().load(doc)
    expect(addFreeEdgeRailings({ kind: 'floor', id: 'f' })).toBe(false)
    expect(JSON.stringify(useUI.getState().toasts)).toContain(NO_DROP)
    expect(NO_DROP).toBe('No edge here drops more than 0.6 m')
  })

  it('a 1.2 m platform gets railings on its open sides', () => {
    const made = freeEdgeRailings(houseWith(platform(1.2)), { kind: 'floor', id: 'f' }, () => 'new')
    expect(made).toHaveLength(1)
    expect(made[0]).toMatchObject({ kind: 'bars', base: 1.2 })
  })

  it('only the open side of a 1.2 m platform, with a wall on the other three, gets the railing', () => {
    const walls = { w: wallAlong('w', { x: 0, z: 0 }, { x: 4, z: 0 }), v: wallAlong('v', { x: 4, z: 0 }, { x: 4, z: 4 }), u: wallAlong('u', { x: 4, z: 4 }, { x: 0, z: 4 }) }
    const made = freeEdgeRailings(houseWith(platform(1.2), { walls }), { kind: 'floor', id: 'f' }, () => 'new')
    expect(made).toHaveLength(1)
    expect(made[0].nodes).toEqual([{ x: 0, z: 4 }, { x: 0, z: 0 }])
  })

  it('a terrace over the garden drops to the ground, so it gets railings', () => {
    const doc: HouseDoc = {
      ...emptyDoc(),
      levels: [{ id: GROUND_LEVEL_ID, height: 2.7 }, { id: 'up', height: 2.7, base: 2.8 }],
      floors: { t: { ...platform(0), id: 't', levelId: 'up' } },
    }
    expect(freeEdgeRailings(doc, { kind: 'floor', id: 't' }, () => 'new')).toHaveLength(1)
  })
})
