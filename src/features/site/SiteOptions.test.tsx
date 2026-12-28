// v19 track S: the Site card's quick picks (SPEC v19 rule 9). A press arms its tool with the value that tool's own card
// holds. The tests call the arm functions the buttons call: the repo's tests run in node, with no DOM to click.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID, RAILING_MAX, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { useUI } from '../../core/ui'
import { useFurnitureTool } from '../furniture/furnitureToolStore'
import { railingMax } from '../railings/railingKinds'
import { useRailingSettings } from '../railings/railingSettings'
import { SiteOptions } from './SiteOptions'
import { armFence, armGround, armPlant, FENCE_PICKS, GROUND_PICKS, groundHeight, PLANT_PICKS } from './quickPicks'

beforeEach(() => {
  useUI.setState({
    tool: 'select',
    activeLevelId: GROUND_LEVEL_ID,
    floorMode: 'floor',
    floorMaterial: 'oak',
    floorSettings: { height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } },
  })
  useRailingSettings.setState({ look: 'plain-bars', height: 1 })
  useFurnitureTool.setState({ picked: null })
})

describe('the Site card', () => {
  it('lists the ground finishes, the fence kinds and the plants, one button each', () => {
    const markup = renderToStaticMarkup(<SiteOptions />)
    for (const { label } of [...GROUND_PICKS, ...FENCE_PICKS, ...PLANT_PICKS]) {
      expect(markup).toContain(`>${label}</button>`)
    }
    for (const heading of ['Ground', 'Fences', 'Plants']) expect(markup).toContain(heading)
  })
})

describe('a ground pick arms the Floor tool with that finish', () => {
  it('water on the ground arms a pool sunk to the floor tool\'s full depth', () => {
    armGround('water')
    const ui = useUI.getState()
    expect(ui.tool).toBe('floor')
    expect(ui.floorMaterial).toBe('water')
    expect(ui.floorSettings.height).toBe(-SUNKEN_DEPTH_MAX)
    expect(ui.floorMode).toBe('floor')
  })

  it('water off the ground is flat, as the floor tool allows no sunken floor there', () => {
    useUI.setState({ activeLevelId: 'upstairs' })
    armGround('water')
    expect(useUI.getState().floorSettings.height).toBe(0)
  })

  it('the other ground finishes are flat, and the finish picker shows the one picked', () => {
    for (const kind of ['lawn', 'gravel', 'paving', 'deck'] as const) {
      armGround(kind)
      expect(useUI.getState().floorMaterial).toBe(kind)
      expect(useUI.getState().floorSettings.height).toBe(0)
    }
  })

  it('groundHeight is -1.2 only for water on the ground', () => {
    expect(groundHeight('water', true)).toBe(-1.2)
    expect(groundHeight('water', false)).toBe(0)
    expect(groundHeight('lawn', true)).toBe(0)
  })

  it('each ground pick, as the card offers it, arms its own finish', () => {
    for (const { kind } of GROUND_PICKS) {
      armGround(kind)
      expect(useUI.getState().floorMaterial).toBe(kind)
    }
  })
})

describe('a fence pick arms the Railing tool with that kind', () => {
  it('each fence kind is armed and the tool is the railing tool', () => {
    for (const { kind } of FENCE_PICKS) {
      armFence(kind)
      expect(useRailingSettings.getState().look).toBe(`plain-${kind}`)
      expect(useUI.getState().tool).toBe('railing')
    }
  })

  it('keeps the height, held to what the kind allows: a fence goes to 1.8 m, bars to 1.5 m', () => {
    useRailingSettings.setState({ height: 1.8 })
    armFence('bars')
    expect(useRailingSettings.getState().height).toBe(railingMax('bars'))
    expect(useRailingSettings.getState().height).toBe(RAILING_MAX)
    armFence('wire')
    expect(useRailingSettings.getState().height).toBe(RAILING_MAX)
    useRailingSettings.setState({ height: 1.8 })
    armFence('wire')
    expect(useRailingSettings.getState().height).toBe(1.8)
  })
})

describe('a plant pick arms the Furniture tool with that kind', () => {
  it('each plant is picked and the tool is the furniture tool', () => {
    for (const { kind } of PLANT_PICKS) {
      armPlant(kind)
      expect(useFurnitureTool.getState().picked).toBe(kind)
      expect(useUI.getState().tool).toBe('furniture')
    }
  })

  it('a press arms it and never unpicks it, unlike a second press in the catalogue', () => {
    armPlant('tree')
    armPlant('tree')
    expect(useFurnitureTool.getState().picked).toBe('tree')
  })
})