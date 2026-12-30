// v57 (SPEC v57 rules 4, 8 and 9): what of Garden's is in the hand, with the tools of the floor, the railing and the furniture on loan.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID, RAILING_MAX, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey, subscribeToolKey } from '../../core/toolKeys'
import type { ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { takePart, useBar } from '../bar/barStore'
import { pickNew } from '../bar/looks'
import { GARDEN_PICTURES, type GardenLook } from '../bar/partPictures'
import { useFurnitureTool } from '../furniture/furnitureToolStore'
import { editRailing, finishRailing } from '../railings/railingEdit'
import { useRailingSettings } from '../railings/railingSettings'
import { enterView, leaveView } from '../view/view'
import { gardenLook, readGarden, useGarden } from './gardenHand'

const ui = () => useUI.getState()
const OAK = { floorMode: 'floor', floorMaterial: 'oak', floorSettings: { height: 0.2, sideFinish: { kind: 'plaster', color: 'chalk' } } } as const
const others = () => ({ floor: ui().floorMaterial, height: ui().floorSettings.height, mode: ui().floorMode, railing: useRailingSettings.getState(), piece: useFurnitureTool.getState().picked })
const theirs = { floor: 'oak', height: 0.2, mode: 'floor', railing: { look: 'glass', height: 1.1 }, piece: 'sofa-3' }

function finishFence() {
  pickNew('garden', 'fence:picket')
  finishRailing([{ x: 0, z: 0 }, { x: 3, z: 0 }])
}

beforeEach(() => {
  ui().setTool('select')
  useHouse.getState().load(emptyDoc())
  useUI.setState({ activeLevelId: GROUND_LEVEL_ID, ...structuredClone(OAK) })
  useRailingSettings.setState({ look: 'glass', height: 1.1 })
  useFurnitureTool.setState({ picked: 'sofa-3', shapes: {} })
  useGarden.setState({ look: 'ground:lawn', fence: null })
})
afterEach(() => leaveView())

describe('a picture of Garden', () => {
  it('arms the tool that lays it, each of them', () => {
    const tools = { ground: 'floor', fence: 'railing', plant: 'furniture', street: 'site' } as Record<string, ToolId>
    for (const { look } of GARDEN_PICTURES) {
      pickNew('garden', look)
      expect([look, gardenLook(), ui().tool, useBar.getState().part]).toEqual([look, look, tools[look.split(':')[0]], 'garden'])
    }
  })

  it('makes a pool as deep as the floor tool allows, and every other ground flat', () => {
    pickNew('garden', 'ground:water')
    expect([ui().floorSettings.height, ui().floorMode]).toEqual([-SUNKEN_DEPTH_MAX, 'floor'])
    pickNew('garden', 'ground:paving')
    expect(ui().floorSettings.height).toBe(0)
    // Taken upstairs, where the tool lays it flat, it is as deep once the ground is in view.
    useUI.setState({ activeLevelId: 'upstairs' })
    pickNew('garden', 'ground:water')
    useUI.setState({ activeLevelId: GROUND_LEVEL_ID })
    expect(ui().floorSettings.height).toBe(-SUNKEN_DEPTH_MAX)
  })

  it('places a plant in the shape it shows', () => {
    pickNew('garden', 'plant:tree:palm')
    expect(useFurnitureTool.getState()).toMatchObject({ picked: 'tree', shapes: { tree: 'palm' } })
  })

  it('is as high, for a fence, as the last fence was, and the first as the last railing', () => {
    pickNew('garden', 'fence:wire')
    expect(useRailingSettings.getState().height).toBe(1.1)
    // A fence made higher by its handle counts as used.
    useRailingSettings.setState({ height: 1.7 })
    ui().setTool('select')
    pickNew('garden', 'fence:picket')
    expect(useRailingSettings.getState()).toEqual({ look: 'plain-picket', height: 1.7 })
    useGarden.setState({ fence: 9 })
    pickNew('garden', 'fence:panel')
    expect(useRailingSettings.getState().height).toBeGreaterThanOrEqual(RAILING_MAX)
    expect(useRailingSettings.getState().height).toBeLessThan(2)
  })
})

it('a fence made higher by hand is Garden’s next one; Railing keeps its own picture and height', () => {
  finishFence()
  ui().setTool('select')
  editRailing(Object.keys(useHouse.getState().doc.railings), { height: 1.4 })
  expect(useRailingSettings.getState()).toEqual({ look: 'glass', height: 1.1 })
  pickNew('garden', 'fence:panel')
  expect(useRailingSettings.getState()).toEqual({ look: 'plain-panel', height: 1.4 })
})

describe('whose a thing in the hand is', () => {
  const cases: [string, () => void, GardenLook | null][] = [
    ['a floor of oak', () => ui().setTool('floor'), null],
    ['a floor of lawn', () => (ui().setFloorMaterial('lawn'), ui().setTool('floor')), 'ground:lawn'],
    ['an opening while lawn is picked', () => (ui().setFloorMaterial('lawn'), ui().setFloorMode('void'), ui().setTool('floor')), null],
    ['a railing of glass', () => ui().setTool('railing'), null],
    ['a fence', () => (useRailingSettings.setState({ look: 'plain-panel' }), ui().setTool('railing')), 'fence:panel'],
    ['a sofa', () => ui().setTool('furniture'), null],
    ['a tree', () => (useFurnitureTool.setState({ picked: 'tree' }), ui().setTool('furniture')), 'plant:tree:broad'],
    ['a hedge', () => (useFurnitureTool.setState({ picked: 'hedge' }), ui().setTool('furniture')), 'plant:hedge'],
    ['a wall while lawn is picked', () => (ui().setFloorMaterial('lawn'), ui().setTool('wall')), null],
  ]
  it.each(cases)('%s', (_name, take, look) => {
    take()
    expect(gardenLook()).toBe(look)
    // However it came into the hand, its name in the row is lit and its picture is the one framed.
    expect(useBar.getState().part === 'garden').toBe(look !== null)
    if (look) expect(useGarden.getState().look).toBe(look)
  })

  it('a fence of Railing’s own strip stays Railing’s (rule 4)', () => {
    pickNew('railing', 'plain-picket')
    expect([useBar.getState().part, useBar.getState().strip]).toEqual(['railing', { mode: 'new', kind: 'railing' }])
    enterView()
    leaveView()
    expect(useBar.getState().part).toBe('railing')
  })
})

describe('what the other parts had', () => {
  const lay = () => {
    for (const look of ['ground:water', 'fence:picket', 'plant:shrub:loose'] as const) pickNew('garden', look)
  }

  it('is theirs again whatever takes Garden out of the hand', () => {
    const ways: [string, () => void][] = [
      ['nothing', () => ui().setTool('select')],
      ['Floor', () => takePart('floor')],
      ['Railing', () => takePart('railing')],
      ['Furniture', () => takePart('furniture')],
      ['Wall', () => takePart('wall')],
      ['Floor, from View mode', () => (enterView(), leaveView(), takePart('floor'))],
    ]
    for (const [name, way] of ways) {
      lay()
      way()
      expect([name, others()]).toEqual([name, theirs])
      ui().setTool('select')
    }
  })

  it('right after the part whose tool Garden needs next', () => {
    useGarden.setState({ look: 'fence:wire' })
    takePart('railing')
    takePart('garden')
    expect([gardenLook(), useBar.getState().part]).toEqual(['fence:wire', 'garden'])
    takePart('railing')
    expect([others(), useBar.getState().part, ui().tool]).toEqual([theirs, 'railing', 'railing'])
  })

  it('and Garden comes back from View mode with what it had', () => {
    // As on a page: View mode has every tool give up what it has begun, and the furniture's puts its piece down.
    const off = subscribeToolKey('Escape', () => (useFurnitureTool.setState({ picked: null }), true))
    for (const look of ['plant:tree:palm', 'ground:water', 'fence:wire', 'street:dutch'] as const) {
      pickNew('garden', look)
      enterView()
      leaveView()
      expect([look, gardenLook(), useBar.getState().part]).toEqual([look, look, 'garden'])
    }
    off()
    expect(emitToolKey('Escape')).toBe(false)
    ui().setTool('select')
    expect(others()).toEqual(theirs)
  })
})

it('reads what the browser kept, and starts with lawn where that is nothing sensible', () => {
  expect(readGarden(null)).toEqual({ look: 'ground:lawn', fence: null })
  expect(readGarden('{"look":"plant:tree:palm","fence":1.4}')).toEqual({ look: 'plant:tree:palm', fence: 1.4 })
  expect(readGarden('{"look":"ground:oak","fence":"high"}')).toEqual({ look: 'ground:lawn', fence: null })
  expect(readGarden('[')).toEqual({ look: 'ground:lawn', fence: null })
})
