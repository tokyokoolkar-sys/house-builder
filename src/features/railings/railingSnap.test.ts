import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import type { FloorShape, Wall } from '../../core/types'
import { railingSnap } from './railingSnap'

const floor: FloorShape = {
  id: 'f',
  levelId: GROUND_LEVEL_ID,
  nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }],
  finish: { kind: 'oak', color: 'chalk' },
  height: 0,
  sideFinish: { kind: 'plaster', color: 'chalk' },
} as FloorShape

const wall: Wall = {
  id: 'w',
  levelId: GROUND_LEVEL_ID,
  a: { x: 6, z: 1 },
  b: { x: 6, z: 5 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
} as Wall

const request = { y: 0, radius: 0.3 }

beforeEach(() => {
  useHouse.getState().load({ ...emptyDoc(), floors: { f: floor }, walls: { w: wall } })
  useUI.setState({ objectSnap: true })
})

describe('railing points snap (SPEC v15 rule 6)', () => {
  it('a point near a floor corner lands on the corner', () => {
    expect(railingSnap({ x: 0.1, z: 0.1 }, GROUND_LEVEL_ID, request)).toEqual({ x: 0, z: 0 })
  })

  it('a point near a wall end lands on the wall end, the object snap ahead of the outline', () => {
    expect(railingSnap({ x: 6.1, z: 1.05 }, GROUND_LEVEL_ID, request)).toEqual({ x: 6, z: 1 })
  })

  it('Ctrl turns the object snap off, and the point then keeps to the outline', () => {
    expect(railingSnap({ x: 6.1, z: 1.05 }, GROUND_LEVEL_ID, { ...request, ctrlKey: true })).toEqual({ x: 6.1, z: 1.05 })
  })

  it('v19: on a lot that is no multiple of the grid, a point near its edge or corner lands exactly on it', () => {
    useHouse.getState().load({ ...emptyDoc(), lot: { w: 24.5, d: 24.5 } })
    expect(railingSnap({ x: -12.1, z: -12.15 }, GROUND_LEVEL_ID, request)).toEqual({ x: -12.25, z: -12.25 })
    expect(railingSnap({ x: 12.2, z: -12.1 }, GROUND_LEVEL_ID, request)).toEqual({ x: 12.25, z: -12.25 })
    expect(railingSnap({ x: 3.3, z: -12.1 }, GROUND_LEVEL_ID, request)).toEqual({ x: 3.3, z: -12.25 })
    // A non-square lot: its long side's edge too.
    useHouse.getState().load({ ...emptyDoc(), lot: { w: 10.5, d: 40.5 } })
    expect(railingSnap({ x: 5.1, z: 20.1 }, GROUND_LEVEL_ID, request)).toEqual({ x: 5.25, z: 20.25 })
    expect(railingSnap({ x: -5.05, z: 7 }, GROUND_LEVEL_ID, request)).toEqual({ x: -5.25, z: 7 })
  })

  it('a point with nothing near it is left as it is', () => {
    expect(railingSnap({ x: 2.2, z: 2.2 }, GROUND_LEVEL_ID, request)).toEqual({ x: 2.2, z: 2.2 })
  })
})
