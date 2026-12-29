import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { useOpeningGhost } from './ghostStore'
import {
  hoverOpeningAt,
  openingBlocksPointer,
  openingClickAction,
  openingMoveAction,
  placeOpeningAt,
} from './placeOpening'

const TOOLS: ToolId[] = ['select', 'wall', 'room', 'opening', 'floor', 'roof', 'paint']

describe('pass-through decision', () => {
  it('blocks the pointer under select, opening and paint, and lets it through under the rest', () => {
    for (const tool of TOOLS) {
      const expected = tool === 'select' || tool === 'opening' || tool === 'paint'
      expect([tool, openingBlocksPointer(tool)]).toEqual([tool, expected])
    }
  })

  it('places only under the opening tool and selects only under select', () => {
    for (const tool of TOOLS) {
      const expected = tool === 'select' ? 'select' : tool === 'opening' ? 'place' : 'none'
      expect([tool, openingClickAction(tool)]).toEqual([tool, expected])
    }
  })

  it('shows a ghost on move only under the opening tool', () => {
    for (const tool of TOOLS) {
      expect([tool, openingMoveAction(tool)]).toEqual([tool, tool === 'opening' ? 'hover' : 'none'])
    }
  })
})

describe('placing from a pointer on an opening', () => {
  beforeEach(() => {
    useHouse.getState().load(emptyDoc())
    useHouse.getState().commit('Draw wall', (draft) => {
      draft.walls.w = {
        id: 'w',
        levelId: 'ground',
        a: { x: 0, z: 0 },
        b: { x: 4, z: 0 },
        bulge: 0,
        finish: {
          left: { kind: 'plaster', color: 'chalk' },
          right: { kind: 'plaster', color: 'chalk' },
        },
      }
    })
    useHouse.getState().load(useHouse.getState().doc)
    useUI.getState().setOpeningPreset('door')
    useUI.setState({ openingFlip: true })
    useOpeningGhost.getState().hide()
  })

  it('hover shows the ghost on the wall it is over, snapped', () => {
    hoverOpeningAt('w', 1.13)
    expect(useOpeningGhost.getState().ghost).toEqual({
      wallId: 'w',
      offset: 1.25,
      movingId: null,
    })
  })

  it('a valid click commits one placement with the current flip', () => {
    placeOpeningAt('w', 2)
    const { doc, past } = useHouse.getState()
    expect(Object.values(doc.openings)).toEqual([
      expect.objectContaining({
        wallId: 'w',
        fill: 'door',
        width: 0.9,
        height: 2.1,
        sill: 0,
        offset: 2,
        flip: true,
        frame: { kind: 'painted', color: '#f6f1e7' },
        leaf: { kind: 'wood', color: '#b98a5e' },
      }),
    ])
    expect(past.map((entry) => entry.label)).toEqual(['Place door'])
  })

  it('nothing is shown over the one just placed until the pointer has left it, then as over any other', async () => {
    const ghost = () => useOpeningGhost.getState().ghost
    hoverOpeningAt('w', 2.1)
    placeOpeningAt('w', 2.1)
    expect(ghost()).toBeNull()
    hoverOpeningAt('w', 2.2)
    expect(ghost()).toBeNull()
    // From the wall onto the door in it, which one event says as leaving the wall and being over the door.
    useOpeningGhost.getState().hide()
    hoverOpeningAt('w', 2.3)
    await Promise.resolve()
    hoverOpeningAt('w', 2.4)
    expect(ghost()).toBeNull()
    hoverOpeningAt('w', 2.6)
    expect(ghost()).toMatchObject({ offset: 2.5 })
    hoverOpeningAt('w', 2.1)
    expect(ghost()).toMatchObject({ offset: 2 })
  })

  it('leaving the walls is leaving it, and so is undoing it', async () => {
    placeOpeningAt('w', 2)
    useOpeningGhost.getState().hide()
    await Promise.resolve()
    hoverOpeningAt('w', 2)
    expect(useOpeningGhost.getState().ghost).toMatchObject({ offset: 2 })
    useHouse.getState().undo()
    placeOpeningAt('w', 2)
    expect(useOpeningGhost.getState().ghost).toBeNull()
    useHouse.getState().undo()
    hoverOpeningAt('w', 2)
    expect(useOpeningGhost.getState().ghost).toMatchObject({ offset: 2 })
  })

  it('an invalid click commits nothing', () => {
    placeOpeningAt('w', 0.2)
    expect(useHouse.getState().past).toHaveLength(0)
    expect(Object.keys(useHouse.getState().doc.openings)).toHaveLength(0)
  })
})
