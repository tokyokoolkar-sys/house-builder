import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act, useEffect } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { stairRise } from '../../core/levels'
import { stairFootprint, stairPlan } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { SelectLayer } from '../../hud/SelectLayer'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { useSlabHoles } from '../floors/floorGeometry'
import * as railing from '../voids/railing'
import { railDraws, stairRails } from './handrails'
import { openSides } from './openSides'
import { StairsLayer } from './StairsLayer'
import { endStairDrag, previewStair } from './stairDrag'
import { STAIR_OFF_LOT, STAIR_THROUGH_WALL } from './stairRules'
import { FIRST_STAIR, useStairSettings } from './stairSettings'
import { bending } from './stairShape'

// The tool's clicks through R3F's real event system, with a renderer that draws nothing (as WallsLayer.test).
const said = vi.hoisted(() => ({ last: null as unknown }))
vi.mock('@react-three/drei', () => ({
  Edges: () => null,
  Html: ({ children }: { children: unknown }) => {
    said.last = children
    return null
  },
}))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100
const canvas = { width: SIZE, height: SIZE, style: {}, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement

const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: {
    addEventListener: () => {},
    removeEventListener: () => {},
    setAnimationLoop: () => {},
  },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement>
let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>

async function mount() {
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    // Straight down, with +x to the right and +z down the screen.
    camera: { position: [0, 20, 0], up: [0, 0, -1] },
  })
  await act(async () => {
    store = root.render(
      <>
        <GroundCatcher />
        <StairsLayer />
        <SelectLayer />
      </>,
    )
  })
  store.getState().camera.lookAt(0, 0, 0)
  store.getState().camera.updateMatrixWorld()
}

type Ground = [x: number, z: number]

const target = {
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
  hasPointerCapture: () => true,
}

/** Sends one DOM pointer event aimed at a point on the ground, or so many pixels off the pixel it is in; the tool hears a release on the window. */
async function send(type: 'Down' | 'Move' | 'Up' | 'Click', [x, z]: Ground, { off, ...keys }: { shiftKey?: boolean; pointerType?: string; off?: [number, number] } = {}) {
  const { camera, scene, events: manager } = store.getState()
  scene.updateMatrixWorld(true)
  const ndc = new THREE.Vector3(x, 0, z).project(camera)
  const [px, py] = [((ndc.x + 1) / 2) * SIZE, ((1 - ndc.y) / 2) * SIZE]
  const [offsetX, offsetY] = off ? [Math.round(px) + off[0], Math.round(py) + off[1]] : [px, py]
  await act(async () => {
    const name = type === 'Click' ? ('onClick' as const) : (`onPointer${type}` as const)
    const event = {
      type: type.toLowerCase(),
      pointerId: 1,
      button: 0,
      buttons: type === 'Down' || (type === 'Move' && held) ? 1 : 0,
      shiftKey: false,
      ctrlKey: false,
      ...keys,
      offsetX,
      offsetY,
      clientX: offsetX,
      clientY: offsetY,
      target,
      stopPropagation: () => {},
      preventDefault: () => {},
    }
    if (type !== 'Move') held = type === 'Down'
    manager.handlers![name](event as unknown as PointerEvent)
    const { clientX, clientY, shiftKey, pointerType } = event as typeof event & { pointerType?: string }
    if (type === 'Up') window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, clientX, clientY, shiftKey, pointerType }))
  })
}
let held = false

/** Pressed at `from` and let go at `to`, by way of it; the browser's click follows. */
async function drag(from: Ground, to: Ground = from, keys = {}) {
  await send('Down', from, keys)
  if (to !== from) await send('Move', to, keys)
  await send('Up', to, keys)
  await send('Click', to, keys)
}
/** One frame, after which the ghost is where the pointer is. */
const frame = () => act(async () => store.getState().advance(1))
/** The picture with the placed stair in it, and the next one's beginning, which empties the hand. */
async function pictures() {
  await frame()
  await frame()
}
/** Hovers there; whether the ghost is red, and what it says. */
async function hover(at: Ground) {
  said.last = null
  useUI.setState({ pointerWorld: new THREE.Vector3(at[0], 0, at[1]) })
  await send('Move', at)
  await frame()
  return said.last
}

const stairs = () => Object.values(useHouse.getState().doc.stairs)
const labels = () => useHouse.getState().past.map((entry) => entry.label)

/** The tool in the hand, in this house. */
async function open(doc: HouseDoc = emptyDoc(), levelId = 'ground') {
  await act(async () => {
    useHouse.getState().load(doc)
    useUI.getState().setActiveLevel(levelId)
    useUI.getState().setTool('stair')
  })
}
const chalk = { kind: 'plaster' as const, color: 'chalk' as const }
const wall = (id: string, [x1, z1, x2, z2]: number[], levelId = 'ground') => ({ id, levelId, a: { x: x1, z: z1 }, b: { x: x2, z: z2 }, bulge: 0, finish: { left: chalk, right: chalk } })

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  held = false
  useHouse.getState().load(emptyDoc())
  useStairSettings.setState(FIRST_STAIR, true)
  useUI.getState().setTool('stair')
  await mount()
})
afterEach(async () => {
  // Out of the hand, so that it forgets the way R chose.
  await act(async () => useUI.getState().setTool('wall'))
  await act(async () => root.unmount())
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the stair tool (SPEC v55 rules 21 to 24)', () => {
  it('a press and a drag place a whole stair climbing the way dragged, as one step; the hand is empty and the stair selected', async () => {
    await drag([1.1, -1.9], [1.4, 3])
    await pictures()
    expect(labels()).toEqual(['Place stair'])
    const [stair] = stairs()
    expect(stair).toMatchObject({ levelId: 'ground', at: { x: 1, z: -2 }, dir: 1, width: 1, style: 'classic', handrail: 'auto', railing: true })
    expect(useUI.getState()).toMatchObject({ tool: 'select', selection: { kind: 'stair', id: stair.id } })
  })

  it.each([[[5, 0], 0], [[0, 5], 1], [[-5, 0], 2], [[0, -5], 3]] as [Ground, number][])('a drag to %j climbs way %i', async ([x, z], dir) => {
    await drag([0, 0], [x, z])
    expect(stairs()).toMatchObject([{ at: { x: 0, z: 0 }, dir }])
  })

  it('a press without a drag places it as it was shown: along the wall near it, towards more room', async () => {
    const doc = emptyDoc()
    doc.walls.w = wall('w', [-6, 5, 6, 5])
    await open(doc)
    expect(await hover([3, 4])).toBeNull()
    await drag([3, 4])
    // On the grid at z 4, and then against the wall's face at 4.925.
    expect(stairs()).toMatchObject([{ at: { x: 3, z: 4.425 }, dir: 2 }])
    await pictures()
    expect(useUI.getState().selected).toHaveLength(1)
  })

  it('R turns it a quarter, wall or no wall, until the tool is left', async () => {
    const doc = emptyDoc()
    doc.walls.w = wall('w', [-6, 5, 6, 5])
    await open(doc)
    await hover([3, 4])
    await act(async () => void emitToolKey('R'))
    await drag([3, 3.5], undefined, { shiftKey: true })
    await drag([-3, 0], undefined, { shiftKey: true })
    expect(stairs().map((stair) => stair.dir)).toEqual([3, 3])
    await act(async () => useUI.getState().setTool('select'))
    await open(useHouse.getState().doc)
    await drag([3, 4])
    expect(stairs().at(-1)).toMatchObject({ dir: 2 })
  })

  it('Escape while pressed gives it up, and the release places nothing; the tool stays', async () => {
    await send('Down', [1, -2])
    await send('Move', [1, 3])
    await act(async () => void emitToolKey('Escape'))
    await send('Up', [1, 3])
    await send('Click', [1, 3])
    expect(stairs()).toEqual([])
    expect(useUI.getState().tool).toBe('stair')
    expect(emitToolKey('Escape')).toBe(false)
  })

  it('with Shift the tool stays, each stair is a step of its own, and leaving it selects them all', async () => {
    for (const x of [-6, 0, 6]) await drag([x, -4], [x, 2], { shiftKey: true })
    expect(labels()).toEqual(['Place stair', 'Place stair', 'Place stair'])
    expect(useUI.getState().tool).toBe('stair')
    // One is undone before the tool is left: it is not among them.
    await act(async () => useHouse.getState().undo())
    await act(async () => useUI.getState().setTool('select'))
    expect(useUI.getState().selected).toEqual(stairs().map((stair) => ({ kind: 'stair', id: stair.id })))
    expect(stairs()).toHaveLength(2)
  })

  it('left for another tool it selects nothing, and forgets them', async () => {
    await drag([0, -4], [0, 2], { shiftKey: true })
    await act(async () => useUI.getState().setTool('wall'))
    expect(useUI.getState().selected).toEqual([])
    await act(async () => useUI.getState().setTool('stair'))
    await drag([6, -4], [6, 2])
    await pictures()
    expect(useUI.getState().selected).toHaveLength(1)
  })

  it('where it cannot stand it says why, letting go places nothing and the tool stays', async () => {
    const doc = emptyDoc()
    doc.walls.w = wall('w', [3, -5, 3, 5])
    await open(doc)
    await act(async () => void (await hover([0, 0])))
    await send('Down', [0, 0])
    await send('Move', [5, 0])
    await frame()
    expect(said.last).toBe(STAIR_THROUGH_WALL)
    await send('Move', [0, -5])
    said.last = null
    await frame()
    expect(said.last).toBeNull()
    await send('Move', [5, 0])
    await send('Up', [5, 0])
    await send('Click', [5, 0])
    expect(stairs()).toEqual([])
    expect(useUI.getState().tool).toBe('stair')
    expect(await hover([12, 12])).toBe(STAIR_OFF_LOT)
  })

  it('takes the shape, the width and the style of the last stair', async () => {
    useStairSettings.setState({ style: 'plaster', width: 0.9, bends: [{ steps: 9, turn: 'right' }] }, true)
    await drag([-3, -2], [3, -2])
    expect(stairs()).toMatchObject([{ at: { x: -3, z: -2 }, dir: 0, width: 0.9, bends: [{ steps: 9, turn: 'right' }], style: 'plaster' }])
  })

  it('leaves the stair selected however little the drag is: the tool and Select tell a click from a drag alike', async () => {
    const amiss: string[] = []
    for (let x = 0; x <= 6; x++) {
      for (let y = 0; y <= 6; y++) {
        await open()
        await send('Down', [0, 0], { off: [0, 0] })
        await send('Move', [0, 0], { off: [x, y] })
        await send('Up', [0, 0], { off: [x, y] })
        await send('Click', [0, 0], { off: [x, y] })
        await pictures()
        const { tool, selected } = useUI.getState()
        if (tool !== 'select' || stairs().length !== 1 || selected.length !== 1 || selected[0].id !== stairs()[0].id) amiss.push(`${x},${y}: ${stairs().length} placed, ${selected.length} selected`)
      }
    }
    expect(amiss).toEqual([])
  })

  it('R while a drag picks the way does nothing, then or later; pressed and not yet dragged it turns the stair', async () => {
    await send('Down', [-6, -4], { shiftKey: true })
    await send('Move', [-6, 2], { shiftKey: true })
    await act(async () => void emitToolKey('R'))
    await send('Up', [-6, 2], { shiftKey: true })
    await send('Click', [-6, 2], { shiftKey: true })
    // The next one goes the way the last one did, not one R chose.
    await drag([0, -4], undefined, { shiftKey: true })
    await send('Down', [6, 0])
    await act(async () => void emitToolKey('R'))
    await send('Up', [6, 0])
    await send('Click', [6, 0])
    expect(stairs().map((stair) => stair.dir)).toEqual([1, 1, 2])
  })

  describe('between the placing and the hand being empty', () => {
    const hand = () => [useUI.getState().tool, useUI.getState().selected.length]
    const meshCount = () => {
      let count = 0
      store.getState().scene.traverse((object) => void (count += (object as THREE.Mesh).isMesh ? 1 : 0))
      return count
    }

    it('the stair is there at once, with no other over it, and the hand is empty when it has been drawn', async () => {
      await hover([0, 0])
      await drag([0, 0])
      expect(stairs()).toHaveLength(1)
      await frame()
      expect(hand()).toEqual(['stair', 0])
      const drawn = meshCount()
      await frame()
      expect(hand()).toEqual(['select', 1])
      // Without its arrows: the stair alone.
      await act(async () => useUI.getState().setSelected([]))
      expect(drawn).toBe(meshCount())
    })

    it.each(['pointerdown', 'keydown', 'visibilitychange'])('a %s empties the hand at once, before anything else hears it', async (type) => {
      await drag([0, 0], [5, 0])
      let heard: unknown
      window.addEventListener(type, () => void (heard = hand()[0]))
      await act(async () => void window.dispatchEvent(new Event(type)))
      expect(heard).toBe('select')
      expect(hand()).toEqual(['select', 1])
    })

    it('a click places no second stair', async () => {
      await drag([0, 0], [5, 0])
      await drag([0, 6])
      expect(stairs()).toHaveLength(1)
      await pictures()
      expect(hand()).toEqual(['select', 1])
    })

    it('a tool taken meanwhile stays, the stair too when it is taken again', async () => {
      await drag([0, 0], [5, 0])
      await act(async () => useUI.getState().setTool('wall'))
      await pictures()
      expect(hand()).toEqual(['wall', 0])
      await act(async () => useUI.getState().setTool('stair'))
      await pictures()
      expect(hand()).toEqual(['stair', 0])
    })

    it('undone meanwhile, nothing is selected', async () => {
      await drag([0, 0], [5, 0])
      await act(async () => useHouse.getState().undo())
      await pictures()
      expect(hand()).toEqual(['select', 0])
    })

    it('on another storey the hand is empty too', async () => {
      const doc = emptyDoc()
      doc.levels.push({ id: 'up', height: 3 })
      await open(doc)
      await drag([0, 0], [5, 0])
      await act(async () => useUI.getState().setActiveLevel('up'))
      expect(hand()[0]).toBe('select')
    })
  })

  it('left while pressed it places nothing', async () => {
    await send('Down', [0, 0])
    await act(async () => useUI.getState().setTool('select'))
    await send('Up', [0, 5])
    expect(stairs()).toEqual([])
  })

  it('a finger places by its drag and by its tap', async () => {
    const finger = { pointerType: 'touch' }
    await drag([-4, -4], [-4, 2], finger)
    expect(stairs()).toMatchObject([{ dir: 1 }])
    await pictures()
    await act(async () => useUI.getState().setTool('stair'))
    await drag([4, -4], undefined, finger)
    expect(stairs()).toHaveLength(2)
  })
})

describe('a stair of two landings as it is drawn (SPEC v55 rules 1 and 11)', () => {
  const bent: Stair = {
    id: 's',
    levelId: 'ground',
    at: { x: 0, z: 0 },
    dir: 0,
    width: 1,
    finish: { kind: 'wood', color: '#be9060' },
    bends: [
      { steps: 5, turn: 'right' },
      { steps: 4, turn: 'left' },
    ],
  }
  /** How many meshes are drawn, with this handrail and with a wall along the first flight's right, or none. */
  async function meshes(handrail: Stair['handrail'], walled: boolean) {
    const doc = emptyDoc()
    doc.stairs.s = { ...bent, handrail }
    if (walled) doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -1, z: 0.575 }, b: { x: 1.12, z: 0.575 }, bulge: 0, finish: { left: chalk, right: chalk } }
    await act(async () => useHouse.getState().load(doc))
    let count = 0
    store.getState().scene.traverse((object) => void (count += (object as THREE.Mesh).isMesh ? 1 : 0))
    return { count, doc }
  }

  it('draws every flight and landing, and the handrails "auto" has where the wall leaves them', async () => {
    const none = await meshes(undefined, false)
    await act(async () => useHouse.getState().load(emptyDoc()))
    let bare = 0
    store.getState().scene.traverse((object) => void (bare += (object as THREE.Mesh).isMesh ? 1 : 0))
    // A tread fewer than steps in each of three flights, two side rails a flight, and four boxes a landing: its board, its block and two edges.
    const { risers } = stairPlan({ ...bent, going: undefined }, stairRise(none.doc, bent))
    expect(none.count - bare).toBe(risers - 3 + 6 + 8)

    for (const walled of [false, true]) {
      const { count, doc } = await meshes('auto', walled)
      const plan = stairPlan({ ...bent, going: undefined }, stairRise(doc, bent))
      const rails = stairRails(doc.stairs.s, plan, openSides(doc, bent))
      const drawn = railDraws(doc.stairs.s, plan, openSides(doc, bent))
      expect(drawn).toHaveLength(rails.length)
      // A piece between every two points but where it steps up inside a post, and its posts.
      const pieces = (points: { f: number; s: number }[]) => points.slice(1).filter((p, i) => Math.hypot(p.f - points[i].f, p.s - points[i].s) > 1e-6).length
      expect(count - none.count).toBe(drawn.reduce((sum, { points, posts }) => sum + pieces(points) + posts.length, 0))
      expect(rails.find(({ side }) => side === 'right')!.points[0].f > 1).toBe(walled)
    }
  })
})

describe('a stair that changes under what stands round it', () => {
  const plain: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' }, railing: true }
  /** A room over the ground's, so that there is a floor for a hole. */
  function twoStoreys(stair = plain) {
    const doc = emptyDoc()
    doc.levels.push({ id: 'up', height: 3 })
    const corners = [[-6, -6], [7, -6], [7, 6], [-6, 6]]
    for (const levelId of ['ground', 'up']) corners.forEach(([x, z], i) => {
      const [x2, z2] = corners[(i + 1) % 4]
      doc.walls[levelId + i] = wall(levelId + i, [x, z, x2, z2], levelId)
    })
    doc.stairs.s = stair
    return doc
  }
  /** How many meshes are drawn in the red of what cannot stand. */
  function red() {
    let count = 0
    store.getState().scene.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (material?.color?.getHexString() === new THREE.Color(COLOR_INVALID).getHexString()) count++
    })
    return count
  }

  it('is drawn red while a wall stands through it, and stays where it is (rule 34)', async () => {
    await open(twoStoreys())
    expect(red()).toBe(0)
    await act(async () => useHouse.getState().commit('Wall', (draft) => void (draft.walls.w = wall('w', [2, -3, 2, 3]))))
    expect(red()).toBeGreaterThan(10)
    expect(stairs()).toEqual([plain])
    await act(async () => useHouse.getState().undo())
    expect(red()).toBe(0)
  })

  it('goes by the house as stored, as its card, its arrows and the tool do: a repeat makes nothing red', async () => {
    const doc = twoStoreys()
    doc.walls.w = wall('w', [2, 4, 2, 5])
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'w' }], along: { x: 0, y: 0, z: -4 }, count: 2 }
    await open(doc)
    expect(red()).toBe(0)
    // Nor is a copy of a stair, wherever it comes to stand.
    const other = twoStoreys()
    other.walls.w = wall('w', [2, 3, 2, 5])
    other.repeats.r = { id: 'r', members: [{ kind: 'stair', id: 's' }], along: { x: 0, y: 0, z: 4 }, count: 2 }
    await open(other)
    expect(red()).toBe(0)
  })

  it('three landings on a storey made too low are red, and as they were when it is high again', async () => {
    const bends = [{ steps: 4, turn: 'left' as const }, { steps: 4, turn: 'right' as const }, { steps: 6, turn: 'left' as const }]
    await open(twoStoreys({ ...plain, bends }))
    expect(red()).toBe(0)
    await act(async () => useHouse.getState().commit('Level height', (draft) => void (draft.levels[0].height = 2.4)))
    expect(red()).toBeGreaterThan(0)
    await act(async () => useHouse.getState().commit('Level height', (draft) => void (draft.levels[0].height = 3)))
    expect(red()).toBe(0)
    expect(stairs()).toMatchObject([{ bends }])
  })

  it('its hole and its railing upstairs go with it while an arrow holds it (rule 31)', async () => {
    let holes: unknown
    const Holes = () => {
      const seen = useSlabHoles('up')
      useEffect(() => void (holes = seen))
      return null
    }
    const doc = twoStoreys()
    await act(async () => {
      useHouse.getState().load(doc)
      useUI.setState({ activeLevelId: 'up', tool: 'select' })
      root.render(
        <>
          <StairsLayer />
          <Holes />
        </>,
      )
    })
    const runs = vi.spyOn(railing, 'stairRuns')
    const before = holes
    const bent = bending(doc, plain, 0)(0.5).stair
    await act(async () => previewStair(bent, 'Quarter turn'))
    expect(holes).toEqual([stairFootprint(bent, stairRise(doc, bent))])
    expect(runs.mock.calls.at(-1)?.[1]).toEqual(bent)
    await act(async () => endStairDrag(false))
    expect(holes).toEqual(before)
    expect(useHouse.getState().past).toEqual([])
    runs.mockRestore()
  })
})
