// v14 (SPEC rule 7): Plan cuts the active level's walls at PLAN_CUT_HEIGHT above their own bottom.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS, PLAN_CUT_HEIGHT, WALL_CUT_HEIGHT, WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { cutHeight, planSectioned, useCutStore } from './cutStore'
import { docWith } from './testDocs'
import { wallBoxes } from './wallShape'

beforeEach(() => {
  const doc = docWith({ low: [0, 0, 4, 0], raised: [0, 2, 4, 2] })
  doc.levels.push({ id: 'l1', height: 3 })
  doc.walls.raised.base = 0.4
  doc.walls.up = { ...doc.walls.low, id: 'up', levelId: 'l1' }
  useHouse.getState().load(doc)
  useCutStore.setState({ cut: new Set() })
  useUI.setState({ activeLevelId: 'ground', cutaway: 'up', cameraMode: 'orbit', viewing: null })
})

describe('cutHeight in Plan', () => {
  it('cuts an active-level wall at 1.2, whatever the cutaway', () => {
    useUI.setState({ cameraMode: 'plan' })
    for (const cutaway of ['up', 'down', 'cutaway', 'roofOff'] as const) {
      useUI.setState({ cutaway })
      expect(cutHeight('low')).toBe(PLAN_CUT_HEIGHT)
    }
  })

  it("measures from a raised wall's own bottom", () => {
    useUI.setState({ cameraMode: 'plan' })
    // Drawn from its bottom, so 1.2 of it stands over the platform it starts on.
    expect(cutHeight('raised')).toBe(PLAN_CUT_HEIGHT)
  })

  it("leaves another level's wall whole", () => {
    useUI.setState({ cameraMode: 'plan' })
    expect(cutHeight('up')).toBe(3)
    useUI.setState({ activeLevelId: 'l1' })
    expect(cutHeight('low')).toBe(WALL_HEIGHT)
    expect(cutHeight('up')).toBe(PLAN_CUT_HEIGHT)
  })

  it('is unchanged out of Plan', () => {
    expect(cutHeight('low')).toBe(WALL_HEIGHT)
    useUI.setState({ cutaway: 'down' })
    expect(cutHeight('low')).toBe(WALL_CUT_HEIGHT)
    expect(cutHeight('raised')).toBe(WALL_CUT_HEIGHT)
  })

  it('names the walls whose cut top is drawn in the section colour, only in Plan', () => {
    expect(planSectioned('low')).toBe(false)
    useUI.setState({ cameraMode: 'plan' })
    expect(planSectioned('low')).toBe(true)
    expect(planSectioned('up')).toBe(false)
  })
})

describe('a window under the plan cut', () => {
  it('leaves a gap from its sill up to the cut, and nothing over it', () => {
    const window = { ...structuredClone(OPENING_PRESETS.windowSmall), sill: 0.9, height: 1.2, width: 1 }
    const opening = { id: 'w', wallId: 'low', offset: 2, flip: false, frame: { kind: 'painted', color: '#fff' }, leaf: { kind: 'wood', color: '#000' }, ...window } as const
    const boxes = wallBoxes(4, [opening], PLAN_CUT_HEIGHT, [0, 0])
    const over = boxes.filter((box) => box.from >= 1.5 - 1e-9 && box.to <= 2.5 + 1e-9)
    // Only the piece under the sill is left across the window's width.
    expect(over).toEqual([expect.objectContaining({ bottom: 0, top: 0.9 })])
    expect(Math.max(...boxes.map((box) => box.top))).toBe(PLAN_CUT_HEIGHT)
  })
})
