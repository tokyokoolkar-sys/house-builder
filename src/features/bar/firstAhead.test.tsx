// v57 (SPEC v57 rule 56): what a part shows in the hand and leaves in the house is what is asked for before Bounced light: each part of the
// row is used here with each of its pictures, by its own tool, and all that then comes into the scene is compared with what was asked for.
import { act, Suspense } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Mesh, type Object3D } from 'three'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { useLookStore } from '../../core/look'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, RoofStyle, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { allFeatures } from '../../hud/tools'
import { meshSort, standInsFor } from '../../scene/gi/shapesAhead'
import { groundSubscribers } from '../../scene/groundPointer'
import { useHover } from '../../scene/highlight/hoverStore'
import { targetAt } from '../paint/brush'
import { useBrush } from '../paint/brushStore'
import { addToStroke, endStroke } from '../paint/stroke'
import { useFurnitureTool } from '../furniture/furnitureToolStore'
import { useOpeningSettings } from '../openings/openingSettings'
import { newRoof } from '../roofs/room'
import { toolChoices } from '../roofs/toolChoices'
import { knifePush, resetKnife, useKnife } from '../shapes/knife/knifeStore'
import { useShapeTool } from '../shapes/shapeToolStore'
import { FIRST_STAIR, newStair } from '../stairs/stairSettings'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { choose, takePart, useBar } from './barStore'
import { nextStep } from './handsParts'
import { partRecord } from './kinds'
import { ROW, type PartId } from './kinds/row'
import { pickNew } from './looks'
import { picturesNow } from './pictures'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
vi.mock('../../scene/lines/Line', async () => {
  const { MeshBasicMaterial } = await import('three')
  const { createElement } = await import('react')
  return {
    Line: ({ transparent = false, depthTest = true, depthWrite = true, dashed = false }: Record<string, boolean>) => {
      const material = Object.assign(new MeshBasicMaterial({ transparent, depthTest, depthWrite }), { dashed, isLine: true })
      return createElement('mesh', { material, name: 'line', raycast: () => null }, createElement('boxGeometry'))
    },
  }
})
const { tiled } = vi.hoisted(() => ({ tiled: <A extends unknown[]>(draw: (...of: A) => { wrapS: number; wrapT: number } | null) => (...of: A) => {
  const texture = draw(...of)
  if (texture) texture.wrapS = texture.wrapT = 1000
  return texture
} }))
// A street sees to its own shaders, and stays out of the picture until it has them.
vi.mock('../street/StreetLayer', () => ({ StreetLayer: () => null }))
vi.mock('../finishes/textures', async (real) => { const module = await real<Record<string, never>>(); return { ...module, finishTexture: tiled(module.finishTexture) } })
vi.mock('../finishes/normalMaps', async (real) => { const module = await real<Record<string, never>>(); return { ...module, finishNormalMap: tiled(module.finishNormalMap) } })

/** A room with a storey over it, which has a floor; round, for the one roof that no other room can have. */
function house(round: boolean): HouseDoc {
  const doc = emptyDoc()
  const levelId = doc.levels[0].id
  const finish = { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() }
  const corners = (round ? [[-6, -3], [0, -3]] : [[-6, -6], [0, -6], [0, 0], [-6, 0]]).map(([x, z]) => ({ x, z }))
  corners.forEach((a, i) => (doc.walls['w' + i] = { id: 'w' + i, levelId, a, b: corners[(i + 1) % corners.length], bulge: round ? 3 : 0, finish }))
  return doc
}
/** And with one of each thing that a finish of its own goes on. */
function withAll(roof: RoofStyle): HouseDoc {
  const doc = house(false)
  const levelId = doc.levels[0].id
  const nodes = [{ x: 1, z: 1 }, { x: 7, z: 1 }, { x: 7, z: 7 }, { x: 1, z: 7 }]
  const bulges = [0, 0, 0, 0]
  doc.floors.f = { id: 'f', levelId, height: 0, nodes, bulges, finish: DEFAULT_FINISH.floor('oak'), sideFinish: DEFAULT_FINISH.wall() }
  doc.roofs.r = newRoof('r', { nodes, bulges }, { ...toolChoices(), finishes: undefined, levelId, style: roof })
  doc.columns.c = { id: 'c', levelId, at: { x: 2, z: -2 }, section: 'square', width: 0.3, height: 2.7, finish: DEFAULT_FINISH.steel() }
  doc.stairs.s = newStair(doc, { id: 's', levelId, at: { x: 4, z: -3 }, dir: 0, width: 1 }, FIRST_STAIR)
  return doc
}
/** And with a storey over it that has a floor, for the openings that are cut into one. */
function twoStoreys(): HouseDoc {
  const doc = house(false)
  doc.levels.push({ ...doc.levels[0], id: 'upper' })
  doc.floors.over = { id: 'over', levelId: 'upper', height: 0, nodes: [{ x: 1, z: 1 }, { x: 7, z: 1 }, { x: 7, z: 7 }, { x: 1, z: 7 }], bulges: [0, 0, 0, 0], finish: DEFAULT_FINISH.floor('oak'), sideFinish: DEFAULT_FINISH.wall() }
  return doc
}

let rig: Rig
const seen = (into: Map<string, string>, not: ReadonlySet<string>) => {
  for (const mesh of rig.find((o): o is Mesh => o instanceof Mesh || 'isLineSegments' in o)) {
    let shown = true
    for (let o: Object3D | null = mesh; o; o = o.parent) shown &&= o.visible
    if (!shown) continue
    const path: string[] = []
    for (let o: Object3D | null = mesh; o && path.length < 4; o = o.parent) path.push(o.name || o.type)
    for (const material of [mesh.material].flat()) {
      if (!material.visible || not.has(mesh.uuid + material.uuid)) continue
      const sort = meshSort(mesh, material)
      if (!into.has(sort)) into.set(sort, `${material.type}${material.transparent ? ' seen through' : ''}${'map' in material && material.map ? ' with a pattern' : ''}${mesh.receiveShadow ? ' in shadow' : ''}: ${path.join(' < ')}`)
    }
  }
}
const now = () => {
  const all = new Set<string>()
  for (const mesh of rig.find((o): o is Mesh => o instanceof Mesh || 'isLineSegments' in o)) for (const material of [mesh.material].flat()) all.add(mesh.uuid + material.uuid)
  return all
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useLookStore.setState({ look: 'new' })
})
afterEach(async () => {
  await rig.unmount()
  useUI.getState().setTool('select')
  useBar.setState({ part: null, choice: null, strip: null })
  useHover.setState({ hover: null })
  resetKnife()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

type Gesture = () => Promise<void>
/** Where the wall behind is met from above on its face, and not on its top. */
const ON_WALL: World = [-3, 1.5, -5.92]

/** Every way a hand uses a part, until one of them has changed the house. */
async function laid(part: PartId, look: string | null) {
  const over = part === 'floor' && look?.startsWith('opening:')
  const doc = over ? twoStoreys() : part === 'paint' ? withAll(look === 'roof:membrane' ? 'flat' : 'gable') : house(look === 'cone' && part === 'roof')
  await act(async () => useHouse.getState().load(doc))
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: over ? 'upper' : 'ground', cutaway: 'up', toasts: [] })
  rig = await mountScene(<>{allFeatures.map(({ Layer }, i) => <Layer key={i} />)}</>)
  await rig.frame()
  const before = now()
  const steps = JSON.stringify(useHouse.getState().doc)
  // In a colour that nothing of the house has: the same finish again would change nothing.
  useBrush.setState({ color: '#336655' })
  await act(async () => (look === null ? takePart(part) : pickNew(part, look)))
  if (part === 'roof') await act(async () => choose('room'))
  const drawn = new Map<string, string>()
  const look_ = async () => {
    await rig.frame()
    await rig.frame()
    seen(drawn, before)
  }
  const to = async (at: World, button = 0) => {
    useUI.setState({ pointerWorld: { x: at[0], y: at[1], z: at[2] } as never })
    await rig.send('Move', at, button)
    await look_()
  }
  const lift = () => act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0, clientX: 0, clientY: 0 })))
  const drag = (a: World, b: World): Gesture => async () => {
    await to(a)
    await rig.send('Down', a, 1)
    await to(b, 1)
    await rig.send('Up', b)
    await lift()
  }
  const clicks = (...spots: World[]): Gesture => async () => {
    for (const at of spots) {
      await to(at)
      await rig.click(at)
      await lift()
      await look_()
    }
    await act(async () => void emitToolKey('Enter'))
  }
  const stroke: Gesture = async () => {
    const [family] = look!.split(':')
    const [kind, id, name] = ({ wall: ['wall', 'w0', 'sideA'], floor: ['floor', 'f', 'top'], roof: ['roof', 'r', 'slopes'], trim: ['column', 'c', 'body'], stair: ['stair', 's', 'body'] } as const)[family as 'wall']
    const selection = { kind, id } as Selection
    const point = { x: 0, z: 0 }
    await act(async () => useHover.setState({ hover: { selection, tag: { selection }, part: name, point } }))
    await look_()
    await act(async () => addToStroke(targetAt(useHouse.getState().doc, { selection }, name, point)))
    await look_()
    await act(async () => endStroke())
  }
  const push: Gesture = async () => {
    await look_()
    await act(async () => useKnife.setState({ push: 0.4 }))
    await look_()
    await act(async () => knifePush(0.4, true))
  }
  const placed = () => JSON.stringify(useHouse.getState().doc) !== steps
  const y = over ? 2.9 : 0
  const free = clicks([5, y, 2], [5, y, 5], [2, y, 2])
  const near = ([x, , z]: World): World => [x + 0.5, y, z + 1]
  const ways: Gesture[] =
    part === 'paint'
      ? [stroke]
      : look?.startsWith('knife:')
        ? [clicks(ON_WALL, [-2, 1.1, -5.92], ...(look === 'knife:corners' ? [[-3, 1.1, -5.92] as World] : [])), push]
        : look === 'niche' || look === 'shelf'
          ? [clicks(ON_WALL)]
          : part === 'door' || part === 'window'
            ? [clicks([-3, 2.6, 0])]
            : part === 'roof'
              ? [clicks([-3, 2.7, -3])]
              : part === 'railing'
                ? [drag([2, y, 2], [5, y, 5])]
                : [drag([2, y, 2], [5, y, 5]), clicks([2, y, 2]), free]
  for (const way of ways) {
    if (placed()) break
    await way()
    await look_()
  }
  if (!look?.startsWith('knife:')) await to(near([5, 0, 5]))
  expect(placed(), 'nothing was placed').toBe(true)
  return drawn
}

const PART_IDS = ROW.map(({ id }) => id).filter((id) => id !== 'saved')
const ROWS = PART_IDS.flatMap((part): [PartId, string | null][] => {
  const pictures = partRecord(part)?.strip?.pictures
  return pictures ? picturesNow(pictures).map(({ look }) => [part, look]) : [[part, null]]
})

/** The sorts that are asked for before Bounced light with this in the hand. */
async function askedFirst(part: PartId, look: string | null): Promise<ReadonlySet<string>> {
  rig = await mountScene(
    <Suspense>
      <group name="ahead">{nextStep(new Set(), part, look)!.drawn}</group>
    </Suspense>,
  )
  const there = () => rig.find((o): o is Object3D => o.name === 'ahead')
  // What a Screen wears is drawn first.
  for (let i = 0; i < 200 && there().length === 0; i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  return new Set(standInsFor(...there()).map((one) => one.userData.shapeKey as string))
}

/** All that it draws and that was not asked for first, as the house has it. */
async function forgotten(part: PartId, look: string | null, cuts = look === 'niche'): Promise<string[]> {
  const drawn = await laid(part, look)
  expect(drawn.size).toBeGreaterThan(0)
  await rig.unmount()
  const asked = await askedFirst(part, look)
  // What is cut into a wall leaves the wall as it was drawn before.
  return [...drawn].filter(([sort, name]) => !asked.has(sort) && !(cuts && name.startsWith('MeshStandard'))).map(([, name]) => name)
}

describe.each(['new', 'classic'] as const)('in %s, all that shows in the hand and stays in the house is asked for first', (drawnAs) => {
  beforeEach(() => useLookStore.setState({ look: drawnAs }))
  it.each(ROWS)('%s %s', async (part, look) => {
    expect(await forgotten(part, look)).toEqual([])
  }, 30_000)
})

describe('as it was used last', () => {
  const brick = { kind: 'brick', color: 'sage' } as const
  const metal = { kind: 'metal', color: 'sage' } as const
  const ways: [string, PartId, string | null, () => void][] = [
    ['a roof in tiles with brick ends', 'roof', 'hip', () => useUI.getState().setRoofSettings({ finishes: { pitched: { slopes: { kind: 'clayTile', color: 'sage' }, ends: brick } } })],
    ['a wooden column', 'column', 'round', () => useUI.getState().setColumnSettings({ finish: { kind: 'wood', color: 'sage' } })],
    ['a floor on brick sides', 'floor', 'tile', () => useUI.getState().setFloorSettings({ height: 0.4, sideFinish: brick })],
    ['a wardrobe of metal', 'furniture', 'wardrobe', () => useFurnitureTool.setState({ used: { wardrobe: { finish: metal } } })],
    ['a box that cuts', 'shape', 'box', () => useShapeTool.setState({ mode: 'cut' })],
    ['a box of brick', 'shape', 'box', () => useShapeTool.setState({ used: { box: { finish: brick } } })],
    ['a window with a wooden frame', 'window', 'window:wide', () => useOpeningSettings.setState(({ window }) => ({ window: { ...window, used: { ...window.used, frame: { kind: 'wood', color: 'sage' } } } }))],
  ]
  it.each(ways)('%s', async (_, part, look, as) => {
    const kept = [useUI.getState(), useFurnitureTool.getState(), useShapeTool.getState(), useOpeningSettings.getState()] as const
    as()
    try {
      expect(await forgotten(part, look, useShapeTool.getState().mode === 'cut')).toEqual([])
    } finally {
      await rig.unmount()
      const [{ roofSettings, columnSettings, floorSettings }, furniture, shape, opening] = kept
      useUI.setState({ roofSettings, columnSettings, floorSettings })
      useFurnitureTool.setState(furniture)
      useShapeTool.setState(shape)
      useOpeningSettings.setState(opening)
    }
  }, 30_000)
})

it('a part that shows only marks asks for those, and an empty hand for nothing first', () => {
  expect(nextStep(new Set(), 'measure', null)).toMatchObject({ first: true, held: true })
  expect(nextStep(new Set(), null, null)).toMatchObject({ first: false, held: false })
})
