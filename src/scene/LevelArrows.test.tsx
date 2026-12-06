// The level arrow: only while the card is open, drags through setLevelHeight, and is not "elsewhere" to the picker.
import { BoxGeometry, Group, Mesh, PerspectiveCamera, Scene as ThreeScene } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../core/constants'
import { emptyDoc } from '../core/doc'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { levelHeightProblem } from '../core/levels'
import { addOpening, docWith } from '../features/walls/testDocs'
import { mountScene, type Rig } from '../features/walls/testRig'
import { setLevelPanel, useLevelCard } from '../hud/levelCardStore'
import { arrowCentre, dragArrow, sideView } from './arrowTestKit'
import { groundSubscribers } from './groundPointer'
import { LevelArrows } from './LevelArrows'
import { levelCentre, rayMeets } from './levelArrowMath'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig

async function open(doc = emptyDoc(), panel: 'card' | 'add' | null = 'card') {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'wall', activeLevelId: GROUND_LEVEL_ID, selection: null, toasts: [] })
  setLevelPanel(panel ? { panel, levelId: GROUND_LEVEL_ID } : null)
  rig = await mountScene(<LevelArrows />)
  sideView(rig)
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  setLevelPanel(null)
  useLevelCard.setState({ held: false })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('LevelArrows', () => {
  it('shows an up arrow at the wall tops while the level card is open', async () => {
    await open(docWith({ w: [0, 0, 4, 0], v: [0, 0, 0, 2] }))
    // Over the middle of the walls' box (2, 1), at the level's wall top.
    expect(arrowCentre(rig, 'level')).toEqual([2, 3.5, 1])
  })

  it('is over the lot centre when the level has no walls', async () => {
    await open()
    expect(arrowCentre(rig, 'level')).toEqual([0, 3.5, 0])
  })

  it('is not there with the card closed or the add panel open', async () => {
    await open(emptyDoc(), null)
    expect(arrowCentre(rig, 'level')).toBeUndefined()
    await rig.unmount()
    await open(emptyDoc(), 'add')
    expect(arrowCentre(rig, 'level')).toBeUndefined()
  })

  it('sets the level height, snapped, in one commit', async () => {
    await open()
    await dragArrow(rig, 'level', [[0, 0.8, 0], [0, 0.52, 0]])
    expect(useHouse.getState().doc.levels[0].height).toBe(3.5)
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('holds at the highest level, and refuses with the level toast when an opening would stick out', async () => {
    await open()
    await dragArrow(rig, 'level', [[0, 0.8, 0], [0, 3, 0]])
    expect(useHouse.getState().doc.levels[0].height).toBe(4)
  })
})

describe('levelHeightProblem', () => {
  it('names the opening a lower level would leave sticking out, and is null otherwise', () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'o', 'w', 2, 'door')
    doc.openings.o.height = 2.6
    expect(levelHeightProblem(doc, GROUND_LEVEL_ID, 2.4)).toMatch(/^An opening on .* reaches 2\.6 m/)
    expect(levelHeightProblem(doc, GROUND_LEVEL_ID, 2.7)).toBeNull()
  })
})

describe('levelCentre', () => {
  it('is the middle of the walls on that level only', () => {
    const doc = docWith({ w: [0, 0, 4, 0], v: [0, 0, 0, 2] })
    doc.walls.v.levelId = 'other'
    expect(levelCentre(doc, GROUND_LEVEL_ID)).toEqual({ x: 2, z: 0 })
    expect(levelCentre(doc, 'none')).toEqual({ x: 0, z: 0 })
  })
})

describe('rayMeets', () => {
  it('says whether a press on the canvas lands on the named object', () => {
    const scene = new ThreeScene()
    const group = new Group()
    const box = new Mesh(new BoxGeometry(2, 2, 2))
    box.name = 'arrow:level'
    group.add(box)
    scene.add(group)
    const camera = new PerspectiveCamera(60, 1, 0.1, 100)
    camera.position.set(0, 0, 10)
    camera.updateMatrixWorld()
    scene.updateMatrixWorld(true)
    expect(rayMeets(scene, camera, { x: 0, y: 0 }, 'arrow:level')).toBe(true)
    expect(rayMeets(scene, camera, { x: 0.9, y: 0.9 }, 'arrow:level')).toBe(false)
    expect(rayMeets(scene, camera, { x: 0, y: 0 }, 'arrow:other')).toBe(false)
  })
})
