// v19 track S: every kind of selection mounts and draws its card (SPEC v19, the render check). A railing's selected
// handles once crashed the app for four versions because no test ever rendered a selected railing; this covers each
// kind a selection can be, with edit mode off and on, through the scene's own layers and the selection's card.
import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as THREE from 'three'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../core/doc'
import { duplicate } from '../core/clipboard'
import { cancelPlacing, usePlacing } from '../core/groupActions'
import { DEFAULT_FINISH } from '../core/finishes'
import { useHouse } from '../core/store'
import type { HouseDoc, Selection, SelectionKind } from '../core/types'
import { useUI } from '../core/ui'
import { SelectionBar } from '../features/bar/SelectionBar'
import { OptionsCard } from '../hud/OptionsCard'
import { allFeatures } from '../hud/tools'
import { referenceHouses } from '../dev/referenceHouses'
import { Diorama } from './Diorama'
import { GroundCatcher } from './GroundCatcher'
import { GroupLayer } from './GroupLayer'
import { useNumbers } from './handleNumbers'
import { isHandle } from './isHandle'
import { LevelArrows } from './LevelArrows'
import { PlacingLayer } from './PlacingLayer'

// The same drei stand-ins the other scene tests use; the real Canvas is not mounted, only the layers' trees.
vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))
// The node test environment has no window or canvas. The layers only touch them when they mount (listeners that never
// fire here, and a 2D canvas for a texture), so a stand-in of each is enough; the textures themselves are mocked below.
const noop = () => {}
const pixels = (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4), width, height })
const gradient = () => ({ addColorStop: noop })
const stubContext = () =>
  new Proxy({}, { get: (_, key) => (key === 'getImageData' ? pixels : key === 'createLinearGradient' || key === 'createRadialGradient' ? gradient : noop), set: () => true })
const stubElement = () => ({ width: 0, height: 0, style: {}, getContext: stubContext, toDataURL: () => 'data:,', append: noop, appendChild: noop, remove: noop })
Object.assign(globalThis, {
  window: { addEventListener: noop, removeEventListener: noop },
  document: { createElement: stubElement, body: { append: noop, appendChild: noop, removeChild: noop } },
})
// The floor's and the diorama's speckle textures paint a canvas too.
vi.mock('./textures', async () => {
  const three = await import('three')
  return { speckleTexture: () => new three.Texture(), radialTexture: () => new three.Texture() }
})
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 400
const canvas = { width: SIZE, height: SIZE, style: {}, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement
const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement> | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
})

// The stand-ins are this file's alone.
afterAll(() => {
  Reflect.deleteProperty(globalThis, 'window')
  Reflect.deleteProperty(globalThis, 'document')
})

/** The v19 house plus one object of the kind, and the selection of it. A room is picked by a point inside the house. */
function withOne(kind: SelectionKind): { doc: HouseDoc; selection: Selection } {
  const v19 = referenceHouses().v19
  const first = <T,>(record: Record<string, T>): string => Object.keys(record)[0]
  const level = v19.levels[0].id
  switch (kind) {
    case 'wall': return { doc: v19, selection: { kind, id: first(v19.walls) } }
    case 'opening': return { doc: v19, selection: { kind, id: first(v19.openings) } }
    case 'floor': return { doc: v19, selection: { kind, id: first(v19.floors) } }
    case 'roof': return { doc: v19, selection: { kind, id: first(v19.roofs) } }
    case 'railing': return { doc: v19, selection: { kind, id: first(v19.railings) } }
    case 'furniture': return { doc: v19, selection: { kind, id: first(v19.furniture) } }
    case 'column': return { doc: referenceHouses().cottage, selection: { kind, id: first(referenceHouses().cottage.columns) } }
    case 'stair': return { doc: referenceHouses().cottage, selection: { kind, id: first(referenceHouses().cottage.stairs) } }
    case 'shape': return { doc: referenceHouses().v16, selection: { kind, id: first(referenceHouses().v16.shapes) } }
    case 'room': return { doc: v19, selection: { kind: 'room', id: 'room-v19', levelId: level, at: { x: 0, z: 14 } } }
    case 'repeat': {
      const doc = { ...v19, repeats: { ...v19.repeats } }
      const tree = Object.values(doc.furniture).find((p) => p.kind === 'tree')!
      doc.repeats.rp = { id: 'rp', members: [{ kind: 'furniture', id: tree.id }], along: { x: 0, y: 0, z: 3 }, count: 2 }
      return { doc, selection: { kind, id: 'rp' } }
    }
    case 'void': {
      // A void cuts an upper level's slab, so the house gets one.
      const doc = emptyDoc()
      doc.levels.push({ id: 'up', height: 2.6 })
      doc.voids.v = {
        id: 'v',
        levelId: 'up',
        nodes: [{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }],
        railing: true,
        railingFinish: DEFAULT_FINISH.steel(),
      }
      return { doc, selection: { kind, id: 'v' } }
    }
  }
}

const KINDS: SelectionKind[] = ['wall', 'opening', 'floor', 'roof', 'column', 'stair', 'void', 'room', 'shape', 'repeat', 'railing', 'furniture']

/** The kinds that have the bar and no card (SPEC v55 rule 36, v57 rule 19). */
const IN_BAR: readonly SelectionKind[] = ['wall', 'column', 'stair', 'railing', 'void', 'opening', 'room', 'repeat', 'floor', 'roof', 'shape', 'furniture']

const textOf = (markup: string) => markup.replace(/<[^>]+>/g, '').trim()

/** What the selected object's card and its bar say. The stores' first states are poured full first, as the bar's tests do. */
function shown(): { card: string; bar: string } {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  try {
    return { card: textOf(renderToStaticMarkup(<OptionsCard />)), bar: textOf(renderToStaticMarkup(<SelectionBar />)) }
  } finally {
    restore.forEach((undo) => undo())
  }
}

/** Mounts what the canvas mounts for a house: the diorama, every feature's layer, and the editing layers the app shows. */
async function mountScene() {
  root = createRoot(canvas)
  await root.configure({ gl: renderer as never, events, frameloop: 'never', size: { width: SIZE, height: SIZE, top: 0, left: 0 } })
  let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']> | undefined
  await act(async () => {
    store = root!.render(
      <>
        <GroundCatcher />
        <Diorama />
        {allFeatures.map(({ Layer }, index) => (
          <Layer key={index} />
        ))}
        <LevelArrows />
        <GroupLayer />
        <PlacingLayer />
      </>,
    )
  })
  await act(async () => store!.getState().advance(1 / 60))
  return store!.getState().scene
}

/** Exactly one of the two shows something: the bar for its own kinds, the card for every other. */
function expectOne(kind: SelectionKind): void {
  const { card, bar } = shown()
  const [full, empty] = IN_BAR.includes(kind) ? [bar, card] : [card, bar]
  expect(full).not.toBe('')
  expect(empty).toBe('')
}

describe('every kind of selection mounts and draws its card or its bar', () => {
  it.each(KINDS)('%s: selected under the select tool, then in edit mode', async (kind) => {
    const { doc, selection } = withOne(kind)
    useHouse.getState().load(doc)
    useUI.getState().setTool('select')
    useUI.getState().setSelection(selection)
    expect(useUI.getState().selection).toEqual(selection)

    await mountScene()
    expectOne(kind)

    // Edit mode: the precise handles in place of the size arrows.
    useUI.getState().setEditing(true)
    await act(async () => root!.unmount())
    root = null
    await mountScene()
    expectOne(kind)
    useUI.getState().setEditing(false)
  })
})

/** What is drawn over everything and takes the pointer, the ring, and the numbers; the storey's own arrow is nobody's selection. */
function handlesIn(scene: THREE.Object3D): string[] {
  const found = useNumbers.getState().entries.map(({ props }) => `number of ${props.name}`)
  scene.traverse((object) => {
    const { eventCount = 0 } = (object as { __r3f?: { eventCount?: number } }).__r3f ?? {}
    if (object.name === 'ring' || (eventCount > 0 && isHandle({ object, distance: Infinity }))) found.push(object.name || 'point')
  })
  return found.filter((name) => !name.endsWith('level'))
}

/** A room is copied with its walls; a door or a window goes to the hand of its own tool, under which nothing is selected. */
const NO_COPY: readonly SelectionKind[] = ['room', 'opening']

describe('while a copy waits to be placed', () => {
  afterEach(() => {
    cancelPlacing()
    useUI.getState().setEditing(false)
  })

  it.each(KINDS.flatMap((kind) => (NO_COPY.includes(kind) ? [] : [[kind, false], [kind, true]] as const)))('%s, in edit mode %s: what it was made of has no handle, no ring and no number until it is down', async (kind, editing) => {
    const { doc, selection } = withOne(kind)
    useHouse.getState().load(doc)
    useUI.getState().setTool('select')
    useUI.getState().setSelection(selection)
    useUI.getState().setEditing(editing)
    const scene = await mountScene()
    const before = handlesIn(scene)
    expect(before).not.toEqual([])
    await act(async () => duplicate())
    expect(usePlacing.getState().placing).not.toBeNull()
    expect(handlesIn(scene)).toEqual([])
    await act(async () => cancelPlacing())
    expect(handlesIn(scene).sort()).toEqual(before.sort())
  })
})
