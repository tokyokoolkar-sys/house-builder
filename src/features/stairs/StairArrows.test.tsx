// The stair's two side arrows: where they stand, which side moves, and the stair's own refusal.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { useStairDrag } from './stairDrag'
import { StairArrows } from './StairArrows'
import { STAIR_REFUSED } from './stairRules'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const stair = (): Stair => useHouse.getState().doc.stairs.s

/** A 1 m stair climbing +x from the origin; with a wall along z = 0.75 when asked. */
async function open(wallAt?: number) {
  const doc = wallAt === undefined ? emptyDoc() : docWith({ w: [-5, wallAt, 9, wallAt] })
  doc.stairs.s = { id: 's', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', activeLevelId: GROUND_LEVEL_ID, selection: { kind: 'stair', id: 's' }, toasts: [] })
  rig = await mountScene(<StairArrows stair={stair()} />)
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  useStairDrag.setState({ drag: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('StairArrows', () => {
  it('has one arrow out of each long side, in the middle of its length', async () => {
    await open()
    const right = arrowCentre(rig, 'right')!
    const left = arrowCentre(rig, 'left')!
    // The stair climbs +x, so its right is +z; the arrow is half its length (0.5 m) out from the side.
    expect(right[2]).toBeCloseTo(0.5 + 0.5)
    expect(left[2]).toBeCloseTo(-0.5 - 0.5)
    expect(right[0]).toBeCloseTo(left[0])
    expect(right[0]).toBeGreaterThan(1)
  })

  it('pulling the right side out widens it there only', async () => {
    await open()
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 0.1]])
    // Pulled 0.1 m: the width is 1.1, the foot's middle moved by half, so the left side is still at z -0.5.
    expect(stair().width).toBeCloseTo(1.1)
    expect(stair().at.z).toBeCloseTo(0.05)
    expect(stair().at.z - stair().width / 2).toBeCloseTo(-0.5)
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('pulling the left side out mirrors it', async () => {
    await open()
    await dragArrow(rig, 'left', [[0, 0, -1.5], [0, 0, -0.1]])
    expect(stair().width).toBeCloseTo(1.1)
    expect(stair().at.z).toBeCloseTo(-0.05)
    expect(stair().at.z + stair().width / 2).toBeCloseTo(0.5)
  })

  it('stops at the widest allowed stair', async () => {
    await open()
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 5]])
    // v12: the widest is 2.0 m (1.2 m before).
    expect(stair().width).toBe(2)
  })

  it('stops just short of a wall, with the stair toast once', async () => {
    await open(0.65)
    await dragArrow(rig, 'right', [[0, 0, 1.5], [0, 0, 0.2]])
    // 1.05 m still clears the wall; the next step would not.
    expect(stair().width).toBe(1.05)
    expect(useUI.getState().toasts.filter((t) => t.message === STAIR_REFUSED)).toHaveLength(1)
  })
})
