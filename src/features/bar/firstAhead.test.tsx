// v57 (SPEC v57 rule 56): what a part shows in the hand and leaves in the house is what is asked for before Bounced light: each part of the
// row is used here with each of its pictures, by its own tool, and all that then comes into the scene is compared with what was asked for.
import { act, Suspense, type ReactNode } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Color, Mesh, type Material, type Object3D } from 'three'
import { COLOR_INVALID } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { DEFAULT_FINISH, NATURAL } from '../../core/finishes'
import { levelBase } from '../../core/levels'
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
import type { PartName } from '../../core/pick'
import { styledStair } from '../../core/stairStyles'
import { loadCatalog } from '../catalog/catalogList'
import { catalogStandIns } from '../catalog/catalogMaps'
import { newFacade } from '../facade/facadeEdit'
import { newShape } from '../shapes/shapeRules'
import { newVoid } from '../voids/voidEdits'
import { addOpening } from '../walls/testDocs'
import { roomsFor } from '../walls/useRooms'
import { takesTexture, targetAt, type Target } from '../paint/brush'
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
import { nextStep, TOGETHER } from './handsParts'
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
// A perforated screen draws its holes on a canvas, and what a texture shows until it is here is one: there is a page only while they do.
const { onPage } = vi.hoisted(() => ({
  onPage: <T,>(draw: () => T): T => {
    const drawnOn = new Proxy({}, { get: () => () => undefined, set: () => true })
    Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => drawnOn }) } })
    try {
      return draw()
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  },
}))
vi.mock('../facade/screenMaterial', async (real) => {
  const { screenMaterial } = await real<typeof import('../facade/screenMaterial')>()
  const { surfaceMaterial } = await import('../finishes/materials')
  return {
    screenMaterial: (...of: Parameters<typeof screenMaterial>) => {
      // The finish's own pattern is not to be drawn on it.
      surfaceMaterial('trim', { kind: of[0].kind, color: of[0].color })
      return onPage(() => screenMaterial(...of))
    },
  }
})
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
  addOpening(doc, 'd', 'w2', 2, 'door')
  addOpening(doc, 'o', 'w3', 2, 'windowSmall')
  doc.walls.w0.band = { left: { height: 1, finish: DEFAULT_FINISH.wall() }, right: { height: 1, finish: DEFAULT_FINISH.wall() } }
  doc.walls.w1.facade = { left: newFacade('boards'), right: newFacade('louvreV') }
  doc.walls.w0.facade = { right: newFacade('screen') }
  doc.shapes.b = newShape('b', levelId, 'box', 'solid', { x: 9, z: 9 })
  STYLES.forEach((style, i) => {
    doc.railings[style] = { id: style, levelId, nodes: [{ x: 10 + i, z: 0 }, { x: 10 + i, z: 4 }], kind: 'glass', height: 1, finish: DEFAULT_FINISH.steel(), style }
    doc.stairs[style] = styledStair({ ...newStair(doc, { id: style, levelId, at: { x: 10 + 2 * i, z: -5 }, dir: 0, width: 1 }, FIRST_STAIR) }, style)
  })
  return doc
}
const STYLES = ['classic', 'steelWood', 'glass', 'plaster'] as const
const NAMES: readonly PartName[] = ['sideA', 'sideB', 'bandA', 'bandB', 'facadeA', 'facadeB', 'ends', 'top', 'slopes', 'door', 'frame', 'sides', 'body', 'floor', 'ceiling', 'slabEdge']
/** Every part of the house that a finish of this family and kind can go on. */
function painted(doc: HouseDoc, family: string, kind: string): Target[] {
  const inside = { x: -3, z: -3 }
  const tags = [
    ...(['walls', 'openings', 'floors', 'roofs', 'columns', 'stairs', 'voids', 'shapes', 'railings'] as const).flatMap((of) => Object.keys(doc[of]).map((id) => ({ selection: { kind: of.slice(0, -1), id } as Selection }))),
    ...doc.levels.map(({ id }) => ({ room: { levelId: id, id: roomsFor(doc, id)[0]?.id } })),
  ]
  return tags.flatMap((tag) => NAMES.map((name) => targetAt(doc, tag, name, inside))).filter((one) => one !== null && one.finish.family === family && one.finish.kinds.includes(kind)) as Target[]
}
/** And with a storey over it that is the same, and that has a floor too for the openings that are cut into one. */
function twoStoreys(under: HouseDoc, floor: boolean): HouseDoc {
  const levelId = 'upper'
  const walls = Object.values(under.walls).map((wall) => ({ ...wall, id: wall.id + levelId, levelId }))
  const doc = { ...under, levels: [...under.levels, { ...under.levels[0], id: levelId }], walls: { ...under.walls, ...Object.fromEntries(walls.map((wall) => [wall.id, wall])) } }
  if (floor) doc.floors = { ...doc.floors, over: { id: 'over', levelId, height: 0, nodes: [{ x: 1, z: 1 }, { x: 7, z: 1 }, { x: 7, z: 7 }, { x: 1, z: 7 }], bulges: [0, 0, 0, 0], finish: DEFAULT_FINISH.floor('oak'), sideFinish: DEFAULT_FINISH.wall() } }
  if (under.columns.c) {
    const cut = (x: number) => [{ x, z: 2 }, { x: x + 1, z: 2 }, { x: x + 1, z: 4 }, { x, z: 4 }]
    doc.voids = { plain: { ...newVoid('plain', levelId, cut(2)), railingStyle: undefined }, styled: { ...newVoid('styled', levelId, cut(4)), railingStyle: 'steelWood' } }
  }
  return doc
}

const INVALID = new Color(COLOR_INVALID).getHexString()

// As in the page: a slab upstairs is another mesh before this is there.
beforeAll(async () => {
  await Promise.all([loadManifold(), loadCatalog()])
  onPage(catalogStandIns)
})

let rig: Rig
/** the house before the last part was used */
let stood: HouseDoc
/** what the house had before the last part was used, by sort */
const had = new Map<string, string>()
/** what of the last part was drawn in red */
const red = new Set<string>()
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
      if ('color' in material && (material.color as Color).getHexString() === INVALID) red.add(sort)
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
  // No picture of a texture ever comes: its shader is the same without.
  vi.stubGlobal('Worker', class { postMessage = () => undefined })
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
async function laid(part: PartId, look: string | null, storey: Storey) {
  const over = part === 'floor' && look?.startsWith('opening:')
  const upstairs = over || storey === 'upstairs'
  const below = part === 'paint' ? withAll(look === 'roof:membrane' ? 'flat' : 'gable') : house(look === 'cone' && part === 'roof')
  const doc = upstairs ? twoStoreys(below, over === true || part === 'paint') : below
  stood = doc
  await act(async () => useHouse.getState().load(doc))
  useUI.setState({ tool: 'select', selection: null, selected: [], activeLevelId: upstairs ? 'upper' : 'ground', cutaway: 'up', toasts: [] })
  rig = await mountScene(<>{allFeatures.map(({ Layer }, i) => <Layer key={i} />)}</>)
  await rig.frame()
  const before = now()
  had.clear()
  seen(had, new Set())
  const steps = JSON.stringify(useHouse.getState().doc)
  // In a colour that nothing of the house has: the same finish again would change nothing.
  const brushed = part === 'paint' ? useBrush.getState().texture : undefined
  useBrush.setState({ color: '#336655' })
  await act(async () => (look === null ? takePart(part) : pickNew(part, look)))
  if (brushed) useBrush.setState({ texture: brushed })
  if (part === 'roof') await act(async () => choose('room'))
  const drawn = new Map<string, string>()
  red.clear()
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
    const [family, kind] = look!.split(':')
    const targets = brushed ? Object.keys(NATURAL).flatMap((of) => Object.keys(NATURAL[of as keyof typeof NATURAL]).flatMap((one) => painted(useHouse.getState().doc, of, one))).filter((one, i, all) => takesTexture(one) && all.findIndex((other) => JSON.stringify(other.selection) === JSON.stringify(one.selection) && other.part === one.part) === i) : painted(useHouse.getState().doc, family, kind)
    const [{ selection, part: name }] = targets
    await act(async () => useHover.setState({ hover: { selection, tag: { selection }, part: name, point: { x: 0, z: 0 } } }))
    await look_()
    await act(async () => targets.forEach(addToStroke))
    await look_()
    for (const one of targets) (brushed ? textures : strokes).add(`${one.finish.family} ${one.selection.kind} ${one.part}`)
    await act(async () => endStroke())
  }
  const push = (by: number): Gesture => async () => {
    await look_()
    await act(async () => useKnife.setState({ push: by }))
    await look_()
    await act(async () => knifePush(by, true))
    await look_()
  }
  /** A Screen's pattern is cut a while after it stands: its whole copies are drawn otherwise than its cut ones. */
  const bothFits: Gesture = async () => {
    for (const fit of ['stretch', 'fixed'] as const) {
      await act(async () => useHouse.getState().commit('Fit', (draft) => void Object.values(draft.railings).forEach(({ facade }) => facade?.pattern && Object.assign(facade.pattern, { fit }))))
      const there = () => rig.find((o): o is Mesh => (fit === 'fixed' ? ((o as Mesh).material as Material | undefined)?.vertexColors === true : 'instanceColor' in o && o.instanceColor !== null))
      for (let i = 0; i < 100 && there().length === 0; i++) {
        await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
        await rig.frame()
      }
      expect(there().length, fit).toBeGreaterThan(0)
      await look_()
    }
  }
  const placed = () => JSON.stringify(useHouse.getState().doc) !== steps
  const y = levelBase(doc, doc.levels[doc.levels.length - 1].id)
  const up = ([x, height, z]: World): World => [x, height + y, z]
  const free = clicks([5, y, 2], [5, y, 5], [2, y, 2])
  const near = ([x, , z]: World): World => [x + 0.5, y, z + 1]
  const outline = clicks(up(ON_WALL), up([-2, 1.1, -5.92]), ...(look === 'knife:corners' ? [up([-3, 1.1, -5.92])] : []))
  const ways: Gesture[] =
    part === 'paint'
      ? [stroke]
      : look?.startsWith('knife:')
        ? [outline, push(0.4)]
        : look === 'niche' || look === 'shelf'
          ? [clicks(up(ON_WALL))]
          : part === 'door' || part === 'window'
            ? [clicks(up([-3, 2.6, 0]))]
            : part === 'roof'
              ? [clicks(up([-3, 2.7, -3]))]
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
  if (look === 'plain-screen') await bothFits()
  // And pushed in, which cuts.
  if (look?.startsWith('knife:')) {
    await act(async () => useHouse.getState().load(doc))
    await outline()
    await push(-0.05)()
    expect(Object.values(useHouse.getState().doc.shapes).map(({ mode }) => mode)).toEqual(['cut'])
  }
  // Where it cannot be: where one is already, off the lot, and too small.
  for (const [a, b] of part === 'paint' ? [] : REFUSED.map((way) => way.map(up))) {
    await act(async () => (look === null ? takePart(part) : pickNew(part, look)))
    await to(a)
    await rig.send('Down', a, 1)
    await to(b, 1)
    await rig.send('Up', b)
    await lift()
    await act(async () => void emitToolKey('Escape'))
  }
  if (red.size > 0) reds.add(part)
  return drawn
}
/** what Paint went over, by the finish's family, and what it laid a texture on */
const strokes = new Set<string>()
const textures = new Set<string>()
/** the parts that were seen red */
const reds = new Set<PartId>()
type Storey = 'on the ground' | 'upstairs'
const REFUSED: [World, World][] = [[[2, 0, 2], [5, 0, 5]], [[-3, 0, -3], [-1, 0, -1]], [[-3, 2.6, 0], [-3, 2.6, 0]], [[-3, 2.7, -3], [-3, 2.7, -3]], [[90, 0, 90], [95, 0, 95]], [[3, 0, 3], [3.1, 0, 3.1]]]

const PART_IDS = ROW.map(({ id }) => id).filter((id) => id !== 'saved')
const ROWS = PART_IDS.flatMap((part): [PartId, string | null][] => {
  const pictures = partRecord(part)?.strip?.pictures
  return pictures ? picturesNow(pictures).map(({ look }) => [part, look]) : [[part, null]]
})

/** The sorts that are asked for before Bounced light with this in the hand. */
async function askedFirst(part: PartId, look: string | null): Promise<ReadonlySet<string>> {
  const steps: ReactNode[] = []
  const done = new Set<string>()
  for (let step = nextStep(done, part, look); step?.first; step = nextStep(done, part, look)) {
    done.add(step.name)
    steps.push(<group key={step.name} name="step">{step.drawn}</group>)
  }
  rig = await mountScene(
    <Suspense>
      <group name="ahead">{steps}</group>
    </Suspense>,
  )
  const there = () => rig.find((o): o is Object3D => o.name === 'ahead')
  // What a Screen wears is drawn first.
  for (let i = 0; i < 200 && there().length === 0; i++) await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
  // What a picture has of its own is made at once (TOGETHER).
  if (partRecord(part)?.First) expect(standInsFor(rig.find((o): o is Object3D => o.name === 'step')[0]).length).toBeLessThanOrEqual(TOGETHER)
  return new Set(standInsFor(...there()).map((one) => one.userData.shapeKey as string))
}

/** All that it draws and that was not asked for first, as the house has it. */
async function forgotten(part: PartId, look: string | null, storey: Storey = 'on the ground', cuts = look === 'niche' || look?.startsWith('opening:') === true): Promise<string[]> {
  const drawn = await laid(part, look, storey)
  expect(drawn.size).toBeGreaterThan(0)
  await rig.unmount()
  // It is asked for in the house as it was, which had no texture yet.
  await act(async () => useHouse.getState().load(stood))
  const asked = await askedFirst(part, look)
  // What is cut into a wall or a floor leaves it as it was drawn before, and a perforated screen is made anew with every change of the house.
  const stays = (sort: string) => had.has(sort) && (cuts || /"alphaMap",(?!"null")/.test(sort))
  return [...drawn].filter(([sort]) => !asked.has(sort) && !stays(sort)).map(([, name]) => name)
}

describe.each([['new', 'on the ground'], ['new', 'upstairs'], ['classic', 'on the ground']] as const)('in %s, %s: all that shows in the hand and stays in the house is asked for first', (drawnAs, storey) => {
  beforeEach(() => useLookStore.setState({ look: drawnAs }))
  it.each(ROWS)('%s %s', async (part, look) => {
    expect(await forgotten(part, look, storey)).toEqual([])
  }, 30_000)
})

describe('as it was used last', () => {
  const brick = { kind: 'brick', color: 'sage' } as const
  const metal = { kind: 'metal', color: 'sage' } as const
  const texture = { id: 'brushed_concrete', scale: 1, turn: 0 } as const
  const ways: [string, PartId, string | null, () => void][] = [
    ['a roof in tiles with brick ends', 'roof', 'hip', () => useUI.getState().setRoofSettings({ finishes: { pitched: { slopes: { kind: 'clayTile', color: 'sage' }, ends: brick } } })],
    ['a wooden column', 'column', 'round', () => useUI.getState().setColumnSettings({ finish: { kind: 'wood', color: 'sage' } })],
    ['a floor on brick sides', 'floor', 'tile', () => useUI.getState().setFloorSettings({ height: 0.4, sideFinish: brick })],
    ['a wardrobe of metal', 'furniture', 'wardrobe', () => useFurnitureTool.setState({ used: { wardrobe: { finish: metal } } })],
    ['a box that cuts', 'shape', 'box', () => useShapeTool.setState({ mode: 'cut' })],
    ['a box of brick', 'shape', 'box', () => useShapeTool.setState({ used: { box: { finish: brick } } })],
    ['a column with a texture', 'column', 'round', () => useUI.getState().setColumnSettings({ finish: { kind: 'wood', color: 'sage', texture } })],
    ['a column with a texture that lies plain', 'column', 'square', () => useUI.getState().setColumnSettings({ finish: { kind: 'metal', color: 'sage', texture: { ...texture, hex: false } } })],
    ['a roof with textures', 'roof', 'hip', () => useUI.getState().setRoofSettings({ finishes: { pitched: { slopes: { kind: 'clayTile', color: 'sage', texture }, ends: { ...brick, texture } } } })],
    ['a floor with textured sides', 'floor', 'tile', () => useUI.getState().setFloorSettings({ height: 0.4, sideFinish: { ...brick, texture } })],
    ['a wardrobe with a texture', 'furniture', 'wardrobe', () => useFurnitureTool.setState({ used: { wardrobe: { finish: { ...metal, texture } } } })],
    ['a box with a texture', 'shape', 'box', () => useShapeTool.setState({ used: { box: { finish: { ...brick, texture } } } })],
    ['a window with a texture on its frame', 'window', 'window:wide', () => useOpeningSettings.setState(({ window }) => ({ window: { ...window, used: { ...window.used, frame: { ...metal, texture } } } }))],
    ['a window with a wooden frame', 'window', 'window:wide', () => useOpeningSettings.setState(({ window }) => ({ window: { ...window, used: { ...window.used, frame: { kind: 'wood', color: 'sage' } } } }))],
  ]
  it.each(ways)('%s', async (_, part, look, as) => {
    const kept = [useUI.getState(), useFurnitureTool.getState(), useShapeTool.getState(), useOpeningSettings.getState()] as const
    as()
    try {
      expect(await forgotten(part, look, undefined, useShapeTool.getState().mode === 'cut')).toEqual([])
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

it.each([['roof:membrane', 'on the ground'], ['roof:clayTile', 'on the ground'], ['roof:clayTile', 'upstairs']] as const)('Paint with a texture on the brush, on all that takes one (%s, %s)', async (look, storey) => {
  useBrush.setState({ texture: { id: 'brushed_concrete', scale: 1, turn: 0, color: '#8a8a86' } })
  try {
    expect(await forgotten('paint', look, storey)).toEqual([])
  } finally {
    useBrush.setState({ texture: undefined })
  }
}, 30_000)

it('a part that shows only marks asks for those, and an empty hand for nothing first', () => {
  expect(nextStep(new Set(), 'measure', null)).toMatchObject({ first: true, held: true })
  expect(nextStep(new Set(), null, null)).toMatchObject({ first: false, held: false })
})

it('every part that can be refused was seen in red', () => {
  expect([...reds].sort()).toEqual(['door', 'floor', 'roof', 'shape', 'stair', 'wall', 'window'])
})

it('and laid a texture on every one of them', () => {
  expect([...strokes].filter((one) => !textures.has(one))).toEqual([])
})

it('Paint went over every part of the house that takes a finish', () => {
  expect([...strokes].sort()).toEqual([
    'floor floor top', 'floor room floor', 'roof roof slopes', 'stair stair body',
    'trim column body', 'trim opening door', 'trim opening frame', 'trim railing body', 'trim railing frame', 'trim stair frame', 'trim void body', 'trim void frame', 'trim wall facadeA', 'trim wall facadeB',
    'wall floor sides', 'wall floor slabEdge', 'wall roof ends', 'wall room ceiling', 'wall room slabEdge', 'wall shape body', 'wall wall bandA', 'wall wall bandB', 'wall wall ends', 'wall wall sideA', 'wall wall sideB', 'wall wall top',
  ])
})
