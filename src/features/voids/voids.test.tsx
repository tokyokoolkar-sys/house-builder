// The voids feature in a scene: drawing, selecting, reshaping, its card and its railing.
import { act, useEffect, type ReactElement } from 'react'
import { Mesh, Texture, type BoxGeometry, type Color, type MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FLOOR_Y, HANDLE_COLOR, RAILING_HEIGHT } from '../../core/constants'
import { handleKeyDown } from '../../core/keyboard'
import { useLookStore } from '../../core/look'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import { STYLE_COLOURS } from '../../core/stairStyles'
import { emitToolKey } from '../../core/toolKeys'
import type { HouseDoc, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { selectionPanel } from '../../hud/tools'
import { groundSubscribers } from '../../scene/groundPointer'
import { isMesh, mountScene, type Rig, type World } from '../walls/testRig'
import { house, rect } from './testDocs'
import { VoidOptions } from './VoidOptions'
import { VoidsLayer } from './VoidsLayer'

// There is no canvas to paint the textures on here.
vi.mock('../floors/textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))

/** level 1's floor: the 3 m ground plus the 0.2 m slab on its wall tops */
const BASE = 3.2
/** a point on the floor of the upper level, or of the ground */
const on = (x: number, z: number, base = BASE): World => [x, base, z]

let rig: Rig

interface Setup {
  level?: string
  tool?: ToolId
  doc?: HouseDoc
}

/** The upper level's room with one void over its middle. */
function withVoid(): HouseDoc {
  const doc = house()
  doc.voids.v = {
    id: 'v',
    levelId: 'l1',
    nodes: rect(-1, -1, 1, 1),
    railing: true,
    railingFinish: { kind: 'metal', color: '#6e757d' },
  }
  return doc
}

async function open({ level = 'l1', tool = 'select', doc = withVoid() }: Setup = {}) {
  useHouse.getState().load(doc)
  useUI.getState().setTool(tool)
  useUI.setState({ activeLevelId: level })
  rig = await mountScene(<VoidsLayer />)
}

const drawing = (setup: Setup = {}) => {
  useUI.setState({ floorMode: 'void' })
  return open({ tool: 'floor', doc: house(), ...setup })
}

const voids = () => Object.values(useHouse.getState().doc.voids)
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const key = (name: 'Escape' | 'Enter' | 'Backspace') => act(async () => void emitToolKey(name))
const clicks = async (...points: World[]) => {
  for (const point of points) await rig.click(point)
}
const release = () => act(async () => void window.dispatchEvent(new Event('pointerup')))

const shaped = (type: string) => rig.find(isMesh).filter((m) => m.geometry.type === type)
const circles = () => shaped('CircleGeometry')
const where = (mesh: Mesh) => mesh.getWorldPosition(mesh.position.clone())
/** Steel and glass are boxes. */
const boxes = () => shaped('BoxGeometry')
/** The invisible surface a click selects the void by. */
const picks = () => rig.find(isMesh).filter((m) => m.name === 'void-pick')

beforeEach(() => {
  // The railing's glass is Classic's here, and a page starts with New since v51.
  useLookStore.setState({ look: 'classic' })
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', editing: false, floorMode: 'floor', selection: null, hoveredNode: null, toasts: [], activeLevelId: 'ground' })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('drawing a void', () => {
  // The rig's 100 px screen makes the 12 px snap reach about 1.5 m: these tests check the grid and the lot,
  // so object snapping is off here (its own rules are tested in floors/shape.test.ts and snapping/).
  beforeEach(() => useUI.setState({ objectSnap: false }))
  afterEach(() => useUI.setState({ objectSnap: true }))
  it('commits once when the shape closes on its first point, with the railing on', async () => {
    await drawing()
    await clicks(on(-1, -1), on(1, -1), on(1, 1), on(-1, 1))
    expect(voids()).toEqual([])
    await clicks(on(-1.1, -0.9))
    expect(voids()).toMatchObject([
      {
        levelId: 'l1',
        railing: true,
        // v55 (SPEC v55 rule 49): as the Railing tool's first one.
        railingStyle: 'classic',
        railingFinish: STYLE_COLOURS.classic.frame,
        nodes: rect(-1, -1, 1, 1),
      },
    ])
    expect(voids()[0].id).toBe(Object.keys(useHouse.getState().doc.voids)[0])
    expect(labels()).toEqual(['Add void'])
  })

  it('snaps to the half-metre grid', async () => {
    await drawing()
    await clicks(on(-2.9, -1.9), on(1.2, -1.9), on(1.2, 1.3))
    await key('Enter')
    expect(voids()[0].nodes).toEqual([
      { x: -3, z: -2 },
      { x: 1, z: -2 },
      { x: 1, z: 1.5 },
    ])
  })

  it("places its points on the active level's floor", async () => {
    await drawing()
    await clicks(on(-1, -1), on(1, -1))
    expect(circles().length).toBeGreaterThanOrEqual(2)
    for (const dot of circles()) expect(where(dot).y).toBeCloseTo(BASE + FLOOR_Y + 0.01)
  })

  it('takes a point back with Backspace and drops the shape with Escape', async () => {
    await drawing()
    await clicks(on(-1, -1), on(1, -1), on(1, 1), on(-2, 1.5))
    await key('Backspace')
    await key('Enter')
    expect(voids()[0].nodes).toHaveLength(3)
    await clicks(on(-1, -1), on(1, -1), on(1, 1))
    await key('Escape')
    await key('Enter')
    expect(voids()).toHaveLength(1)
  })

  it('refuses a shape that crosses itself or has no area, as the floor tool does', async () => {
    await drawing()
    // A lopsided bow tie: a symmetric one has no area at all.
    await clicks(on(-1, -1), on(1, 1), on(1, -1), on(-2, 1.5))
    await key('Enter')
    expect(toasts()).toEqual(["A floor can't cross itself"])
    await key('Escape')
    await clicks(on(-1, 0), on(0, 0), on(1, 0))
    await key('Enter')
    expect(toasts()).toContain('A floor needs some area')
    expect(voids()).toEqual([])
    expect(labels()).toEqual([])
  })

  it('adds nothing on the ground and says why', async () => {
    await drawing({ level: 'ground' })
    await clicks(on(-1, -1, 0))
    expect(toasts()).toEqual(['Voids cut the floor of an upper level'])
    expect(circles()).toHaveLength(0)
    await clicks(on(1, -1, 0), on(1, 1, 0))
    await key('Enter')
    expect(voids()).toEqual([])
  })

  it('drops a half-drawn void when the level changes', async () => {
    await drawing()
    await clicks(on(-1, -1), on(1, -1), on(1, 1))
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await act(async () => useUI.getState().setActiveLevel('l1'))
    await key('Enter')
    expect(voids()).toEqual([])
  })

  it('draws nothing in Floor mode or under another tool', async () => {
    await drawing()
    await act(async () => useUI.setState({ floorMode: 'floor' }))
    await clicks(on(-1, -1))
    expect(circles()).toHaveLength(0)
    await act(async () => useUI.setState({ floorMode: 'void', tool: 'wall' }))
    await clicks(on(-1, -1))
    expect(circles()).toHaveLength(0)
  })
})

describe('selecting a void', () => {
  // The rig's 100 px screen makes the 12 px snap reach about 1.5 m: these tests check the grid and the lot,
  // so object snapping is off here (its own rules are tested in floors/shape.test.ts and snapping/).
  beforeEach(() => useUI.setState({ objectSnap: false }))
  afterEach(() => useUI.setState({ objectSnap: true }))
  // In edit mode, where a selected void shows its points (SPEC v9 Q7).
  beforeEach(() => useUI.setState({ editing: true }))

  it('shows its outline but no points out of edit mode', async () => {
    useUI.setState({ editing: false })
    await open()
    await clicks(on(0.5, 0.5))
    expect(rig.find(isMesh).filter((m) => m.type === 'Line2')).toHaveLength(1)
    expect(circles()).toHaveLength(0)
    await act(async () => useUI.getState().setEditing(true))
    expect(circles()).toHaveLength(4)
  })

  it('selects it by a click inside its outline, and only inside', async () => {
    await open()
    await clicks(on(2, 1.5))
    expect(useUI.getState().selection).toBeNull()
    await clicks(on(0.5, 0.5))
    expect(useUI.getState().selection).toEqual({ kind: 'void', id: 'v' })
  })

  it('keeps the ground from hearing the click that selects it', async () => {
    await open()
    const onClick = vi.fn()
    groundSubscribers.add({
      height: BASE,
      handlers: { current: { onClick } },
      point: { current: null },
    })
    await clicks(on(0.5, 0.5))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('has no pick surface under another tool or from another level', async () => {
    await open({ tool: 'wall' })
    expect(picks()).toHaveLength(0)
    await act(async () => useUI.getState().setTool('select'))
    expect(picks()).toHaveLength(1)
    await act(async () => useUI.getState().setActiveLevel('ground'))
    expect(picks()).toHaveLength(0)
    await clicks(on(0.5, 0.5))
    expect(useUI.getState().selection).toBeNull()
  })

  it('shows a handle on each node, on the level floor, while selected', async () => {
    await open()
    expect(circles()).toHaveLength(0)
    await clicks(on(0.5, 0.5))
    expect(circles()).toHaveLength(4)
    for (const handle of circles()) {
      expect(where(handle).y).toBeGreaterThan(BASE)
      expect(where(handle).y).toBeLessThan(BASE + 0.1)
    }
  })

  it('outlines the selected void in the handle white, over the walls that would hide it', async () => {
    await open()
    const lines = () => rig.find(isMesh).filter((m) => m.type === 'Line2')
    expect(lines()).toHaveLength(0)
    await clicks(on(0.5, 0.5))
    const material = lines()[0].material as unknown as {
      color: Color
      depthTest: boolean
    }
    expect(`#${material.color.getHexString()}`).toBe(HANDLE_COLOR)
    expect(material.depthTest).toBe(false)
  })

  const dragCorner = async (to: World) => {
    await clicks(on(0.5, 0.5))
    // the corner at (1, 1)
    await rig.send('Down', where(circles()[2]).toArray(), 1)
    await rig.send('Move', to, 1)
  }

  it('moves a node with the same snapping, one commit on release', async () => {
    await open()
    await dragCorner(on(2.1, 1.4))
    expect(labels()).toEqual([])
    await release()
    expect(voids()[0].nodes[2]).toEqual({ x: 2, z: 1.5 })
    expect(labels()).toEqual(['Move void point'])
  })

  it('abandons a point drag when an undo lands under it, and keeps the redo', async () => {
    await open()
    // Node 0 moved first, as its own undo step.
    await act(async () => useHouse.getState().commit('Move void point', (draft) => void (draft.voids.v.nodes[0] = { x: -1.5, z: -1 })))
    await dragCorner(on(2.1, 1.4))
    await act(async () => useHouse.getState().undo())
    await release()
    expect(voids()[0].nodes).toEqual(rect(-1, -1, 1, 1))
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Move void point'])
  })

  it('gives a point drag up on Escape, staying in edit mode until the next Escape', async () => {
    await open()
    await dragCorner(on(2.1, 1.4))
    const escape = () => act(async () => handleKeyDown({ key: 'Escape', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} }))
    await escape()
    expect(useUI.getState().editing).toBe(true)
    await release()
    expect(labels()).toEqual([])
    await escape()
    expect([useUI.getState().editing, useUI.getState().selection]).toEqual([false, { kind: 'void', id: 'v' }])
  })

  it('refuses a move that would make the outline cross itself', async () => {
    await open()
    await dragCorner(on(-0.5, -2))
    await release()
    expect(voids()[0].nodes).toEqual(rect(-1, -1, 1, 1))
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(["A floor can't cross itself"])
  })

  it('commits nothing for a node let go where it was, or dragged off its level', async () => {
    await open()
    await dragCorner(on(1.1, 1.1))
    await release()
    await dragCorner(on(2, 1.5))
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await release()
    expect(labels()).toEqual([])
  })

  it('names the hovered handle, so a right click removes that point', async () => {
    const doc = withVoid()
    doc.voids.v.nodes = [...rect(-1, -1, 1, 1), { x: -2, z: 0 }]
    await open({ doc })
    await clicks(on(0.5, 0.5))
    await rig.send('Move', where(circles()[4]).toArray())
    expect(useUI.getState().hoveredNode).toEqual({
      kind: 'void',
      id: 'v',
      index: 4,
    })
    await act(async () => void useHouse.getState().deleteShapeNode('void', 'v', 4))
    expect(voids()[0].nodes).toEqual(rect(-1, -1, 1, 1))
    expect(circles()).toHaveLength(4)
  })

  it('is deleted by the generic delete, and undo, redo and a reload bring it back as it was', async () => {
    await open()
    await clicks(on(0.5, 0.5))
    await act(async () => useHouse.getState().deleteSelection())
    expect(voids()).toEqual([])
    expect(circles()).toHaveLength(0)
    expect(labels()).toEqual(['Delete void'])
    await act(async () => useHouse.getState().undo())
    expect(voids()).toEqual(Object.values(withVoid().voids))
    const reloaded = parseDoc(JSON.stringify(useHouse.getState().doc))
    expect(reloaded).not.toBeInstanceOf(Error)
    expect((reloaded as HouseDoc).voids).toEqual(withVoid().voids)
    await act(async () => useHouse.getState().redo())
    expect(voids()).toEqual([])
  })
})

describe('the selected void card', () => {
  it('is registered under "Void"', () => {
    useHouse.getState().load(withVoid())
    expect(selectionPanel('void')).toEqual({
      label: 'Void',
      Options: VoidOptions,
    })
  })

  type Button = ReactElement<{
    selected: boolean
    onClick: () => void
    children: string
  }>
  type Card = ReactElement<{ label: string; children: Button[] }> | null

  /** There is no DOM here, so the card's elements are handed out of a scene component and read. */
  function Probe({ read }: { read: (card: Card) => void }) {
    // The card is the railing switch followed by the finish picker (v6): read the switch.
    const root = VoidOptions() as ReactElement<{ children: [Card, unknown] }> | null
    const card = root ? root.props.children[0] : null
    useEffect(() => read(card))
    return null
  }

  async function openCard() {
    let card: Card = null
    useHouse.getState().load(withVoid())
    rig = await mountScene(<Probe read={(next) => void (card = next)} />)
    const buttons = () => card!.props.children
    return {
      card: () => card,
      shown: () => buttons().map((button) => [button.props.children, button.props.selected]),
      press: (index: number) => act(async () => buttons()[index].props.onClick()),
    }
  }

  it('shows the railing switch only while a void is selected', async () => {
    const { card, shown } = await openCard()
    expect(card()).toBeNull()
    await act(async () => useUI.getState().setSelection({ kind: 'void', id: 'v' }))
    expect(card()!.props.label).toBe('Railing')
    expect(shown()).toEqual([
      ['On', true],
      ['Off', false],
    ])
  })

  it('commits once per change, and not at all when nothing changes', async () => {
    const { shown, press } = await openCard()
    await act(async () => useUI.getState().setSelection({ kind: 'void', id: 'v' }))
    await press(0)
    expect(labels()).toEqual([])
    await press(1)
    await press(1)
    expect(voids()[0].railing).toBe(false)
    expect(shown()).toEqual([
      ['On', false],
      ['Off', true],
    ])
    await press(0)
    expect(voids()[0].railing).toBe(true)
    expect(labels()).toEqual(['Railing off', 'Railing on'])
  })
})

describe('the railing', () => {
  /** a part's box: along, up, across (each part is a box of its own size, so its texture is not stretched) */
  const sizeOf = (m: Mesh): [number, number, number] => {
    const { width, height, depth } = (m.geometry as BoxGeometry).parameters
    return [width, height, depth]
  }
  const heights = () => boxes().map((m) => where(m).y + sizeOf(m)[1] / 2)

  it("stands on the void's level, its rail's top at 1 m, along the open edges", async () => {
    await open()
    expect(Math.max(...heights())).toBeCloseTo(BASE + RAILING_HEIGHT)
    for (const box of boxes()) expect(where(box).y).toBeGreaterThan(BASE)
    // Four 2 m edges: a rail each, 2 bays each, so 8 posts (corners shared) and 8 panels.
    expect(boxes()).toHaveLength(4 + 8 + 8)
  })

  it('is slim steel posts and top rail with glass between, to the stated sizes', async () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(0, -2, 3, 2),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open({ doc })
    /** along, up, across, and the height of the underside above the level floor */
    const parts = boxes().map((m) => [...sizeOf(m), where(m).y - sizeOf(m)[1] / 2 - BASE].map((n) => Number(n.toFixed(3))))
    expect(new Set(parts.map((p) => JSON.stringify(p)))).toEqual(
      new Set([
        JSON.stringify([0.04, 0.96, 0.04, 0]),
        JSON.stringify([4.05, 0.04, 0.05, 0.96]),
        JSON.stringify([0.96, 0.85, 0.012, 0.1]),
      ]),
    )
    const colour = (m: Mesh) => (m.material as MeshStandardMaterial).color.getHexString()
    for (const m of boxes()) {
      const glassy = sizeOf(m)[2] < 0.02
      expect(colour(m)).toBe(glassy ? 'cfe6ef' : '6e757d')
      expect((m.material as MeshStandardMaterial).transparent).toBe(glassy)
    }
  })

  it('goes and comes with its switch', async () => {
    await open()
    await act(async () => useHouse.getState().commit('Railing off', (draft) => void (draft.voids.v.railing = false)))
    expect(boxes()).toHaveLength(0)
    await act(async () => useHouse.getState().undo())
    expect(boxes()).toHaveLength(20)
  })

  it('leaves out the edges along walls, and goes with the floor', async () => {
    const doc = house()
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: rect(0, -2, 3, 2),
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    await open({ doc })
    // One open 4 m edge: a rail, 5 posts, 4 panels.
    expect(boxes()).toHaveLength(1 + 5 + 4)
    for (const box of boxes()) expect(where(box).x).toBeCloseTo(0)
    await act(async () => useHouse.getState().commit('Delete walls', (draft) => void (draft.walls = {})))
    // No walls, no rooms, no floor: nothing left to guard.
    expect(boxes()).toHaveLength(0)
  })

  it('is hidden above the active level; below it answers the select tool only', async () => {
    await open({ level: 'ground' })
    expect(boxes()).toHaveLength(0)
    const doc = withVoid()
    doc.levels.push({ id: 'l2', height: 3 })
    await act(async () => useHouse.getState().load(doc))
    await act(async () => useUI.getState().setActiveLevel('l2'))
    expect(boxes()).toHaveLength(20)
    for (const box of boxes()) expect(box.raycast).toBe(Mesh.prototype.raycast)
    expect(picks()).toHaveLength(1)
    await act(async () => useUI.getState().setTool('column'))
    for (const box of boxes()) expect(box.raycast).not.toBe(Mesh.prototype.raycast)
    expect(picks()).toHaveLength(0)
    await act(async () => useUI.getState().setActiveLevel('l1'))
    for (const box of boxes()) expect(box.raycast).toBe(Mesh.prototype.raycast)
  })
})
