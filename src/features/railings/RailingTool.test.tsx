// The Railing tool without modes (SPEC v55 rule 48), driven through the real events: along an edge, a straight piece, point by point.
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { act, useEffect, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID, COLOR_POP } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { onWindow } from '../../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { giMeshes, glassPanes } from '../../scene/gi/giSource'
import { useGhostMeshes } from '../../scene/highlight/ghostMeshes'
import { ColumnTool } from '../columns/ColumnTool'
import { advance, mount, scene, send, unmount, type World } from '../sizes/pointerHarness'
import { newRoof } from '../roofs/room'
import { useTypedSizeStore } from '../sizes/sizeStore'
import { clearPoints, useRailingDraft } from './railingDraft'
import { edgeCandidates } from './railingEdges'
import type { RailingLook } from './railingLook'
import { useRailingSettings } from './railingSettings'
import { RailingTool } from './RailingTool'

const lines: unknown[] = []
vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))
vi.mock('../../scene/lines/Line', () => ({ Line: ({ points }: { points: unknown }) => (lines.push(points), null) }))

let stop = () => {}
const railings = () => Object.values(useHouse.getState().doc.railings)
const steps = () => useHouse.getState().past.length
const rounded = (nodes: readonly Vec2[]) => nodes.map(({ x, z }) => [x, z].map((n) => Math.round(n * 1e3) / 1e3 + 0))

/** A platform 0.6 m high, x -4..4, z 0..6: its front edge lies across the middle of the screen. */
const platform = (height: number): FloorShape => ({
  id: 'p', levelId: 'ground', height,
  nodes: [{ x: -4, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 6 }, { x: -4, z: 6 }],
  finish: { kind: 'oak', color: '#b98a5e' }, sideFinish: { kind: 'plaster', color: 'chalk' },
})

/** A platform 1.2 m high, x -7..7, z 0..6: seen from above, its corners at z = 6 lie half a metre beyond where they stand. */
const raised = (): FloorShape => ({ ...platform(1.2), nodes: [{ x: -7, z: 0 }, { x: 7, z: 0 }, { x: 7, z: 6 }, { x: -7, z: 6 }] })
/** A flat roof over the ground floor with its edge 0.3 m out from its points, and a storey standing on it. */
function withRoof(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 3 })
  doc.roofs.t = newRoof('t', { nodes: [{ x: -5, z: -4 }, { x: 5, z: -4 }, { x: 5, z: 4 }, { x: -5, z: 4 }], bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 })
  return doc
}
const withRaised = (): HouseDoc => ({ ...emptyDoc(), floors: { p: raised() } })

async function show(doc: HouseDoc, activeLevelId = 'ground') {
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId })
  await mount(<><GroundCatcher /><RailingTool /></>)
}

async function open(height = 0) {
  const doc = emptyDoc()
  doc.floors.p = platform(height)
  useHouse.getState().load(doc)
  await mount(<><GroundCatcher /><RailingTool /></>)
}

/** The page tells the window of each press and release too; a click follows one let go near where it was made. */
async function press(from: World, to: World = from, { kind = 'mouse', ctrlKey = false, detail = 1, through = [] as World[] } = {}) {
  useLastPointer.setState({ kind: kind as 'mouse' | 'touch' })
  if (kind === 'touch') onWindow('pointerdown', 1, 50, 50)
  await send('Down', from, { buttons: 1, ctrlKey })
  for (const at of [...through, ...(to === from ? [] : [to])]) await send('Move', at, { buttons: 1, ctrlKey })
  await advance()
  await send('Up', to, { ctrlKey })
  await act(async () => {
    if (kind === 'touch') onWindow('pointerup', 1, 50, 50)
    else letGoOnWindow()
  })
  if (to === from) await send('Click', to, { ctrlKey, detail })
}
const letGoOnWindow = () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  lines.length = 0
  useRailingSettings.setState({ look: 'classic', height: 1 })
  useUI.setState({ tool: 'railing', activeLevelId: 'ground', selection: null, selected: [], toasts: [], objectSnap: false, pointerWorld: new THREE.Vector3() })
})
afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  clearPoints()
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('with no point set', () => {
  it('lights the edge under the pointer, and a click lays the railing along all of it, following it', async () => {
    await open()
    await send('Move', [1, 0, 0.1])
    await advance()
    expect(lines.at(-1)).toEqual([[-4, 0.02, 0], [4, 0.02, 0]])
    await press([1, 0, 0.1])
    expect(railings()).toHaveLength(1)
    expect(railings()[0]).toMatchObject({ style: 'classic', along: { kind: 'floor', id: 'p', edge: 0 } })
    expect(steps()).toBe(1)
    expect(useRailingDraft.getState().points).toEqual([])
  })

  it('does nothing more for the second press of a double-click on an edge', async () => {
    await open()
    await press([1, 0, 0.1])
    await press([1, 0, 0.1], undefined, { detail: 2 })
    expect(railings()).toHaveLength(1)
    expect(useUI.getState().toasts).toEqual([])
  })

  it('draws one straight piece on part of an edge, both ends caught by it, with no link', async () => {
    await open()
    await press([-1, 0, 0.1], [2, 0, 0.1])
    expect(railings()).toHaveLength(1)
    expect(rounded(railings()[0].nodes)).toEqual([[-1, 0], [2, 0]])
    expect(railings()[0].along).toBeUndefined()
    expect(steps()).toBe(1)
    expect(useRailingDraft.getState().points).toEqual([])
  })

  it('stands a piece begun on a platform’s edge on the platform', async () => {
    await open(0.6)
    await press([-1, 0.6, 0.05], [2, 0.6, 0.05])
    expect(rounded(railings()[0].nodes)).toEqual([[-1, 0], [2, 0]])
    expect(railings()[0].base).toBe(0.6)
  })

  it('draws one straight piece away from every edge, and a finger does the same', async () => {
    await open()
    await press([-2, 0, -4], [2, 0, -4])
    await press([-2, 0, -5], [2, 0, -5], { kind: 'touch' })
    expect(railings().map((r) => rounded(r.nodes))).toEqual([[[-2, -4], [2, -4]], [[-2, -5], [2, -5]]])
  })

  it('sets the first point at a corner that points catch, and away from every edge', async () => {
    await open()
    await press([3.9, 0, 0.1])
    expect(rounded(useRailingDraft.getState().points)).toEqual([[4, 0]])
    await act(async () => clearPoints())
    await press([0, 0, -4])
    expect(rounded(useRailingDraft.getState().points)).toEqual([[0, -4]])
    expect(railings()).toEqual([])
  })

  it('lights no edge with Ctrl held: the click is a first point', async () => {
    await open()
    await press([1, 0, 0.1], undefined, { ctrlKey: true })
    expect(railings()).toEqual([])
    expect(useRailingDraft.getState().points).toHaveLength(1)
  })

  it('lays nothing when Esc is pressed while pulling, or the hand comes back', async () => {
    await open()
    await send('Down', [-2, 0, -4], { buttons: 1 })
    await send('Move', [2, 0, -4], { buttons: 1 })
    await act(async () => void emitToolKey('Escape'))
    await act(async () => letGoOnWindow())
    expect(railings()).toEqual([])
    const back: World = [1, 0, 0.1]
    await press(back, back, { through: [[3, 0, 0.1], back] })
    expect(railings()).toEqual([])
    expect(useRailingDraft.getState().points).toEqual([])
  })
})

describe('point by point', () => {
  it('no edge lights once a point is set, and a drag then lays nothing', async () => {
    await open()
    await press([0, 0, -4])
    lines.length = 0
    await send('Move', [1, 0, 0.1])
    await advance()
    expect(lines).toEqual([])
    await press([-2, 0, -4], [2, 0, -4])
    expect(railings()).toEqual([])
    expect(useRailingDraft.getState().points).toHaveLength(1)
    await press([1, 0, 0.1])
    await act(async () => void emitToolKey('Enter'))
    expect(rounded(railings()[0].nodes)).toEqual([[0, -4], [1, 0]])
  })
})

describe('a press that the house or the storey changes under', () => {
  const pull = async () => {
    await send('Down', [-3, 0.6, 0.05], { buttons: 1 })
    await send('Move', [2, 0.6, 0.05], { buttons: 1 })
    await advance()
  }

  it('lays nothing after an undo, dragged or not, and the redo stays', async () => {
    for (const dragged of [true, false]) {
      useHouse.getState().load(emptyDoc())
      useHouse.getState().commit('Floor', (draft) => void (draft.floors.p = platform(0.6)))
      await mount(<><GroundCatcher /><RailingTool /></>)
      if (dragged) await pull()
      else await send('Down', [1, 0.6, 0.05], { buttons: 1 })
      await act(async () => useHouse.getState().undo())
      await act(async () => letGoOnWindow())
      if (!dragged) await send('Click', [1, 0.6, 0.05])
      expect(railings()).toEqual([])
      expect(useRailingDraft.getState().points).toEqual([])
      await act(async () => useHouse.getState().redo())
      expect(Object.keys(useHouse.getState().doc.floors)).toEqual(['p'])
      await unmount()
    }
    await open()
  })

  it('adds no point to those set', async () => {
    await show(withRaised())
    await press([-5, 1.2, 3], undefined, { ctrlKey: true })
    const { points } = useRailingDraft.getState()
    expect(points).toHaveLength(1)
    await send('Down', [2, 1.2, 3], { buttons: 1 })
    await act(async () => useHouse.getState().commit('Other', (draft) => void delete draft.floors.p))
    await act(async () => letGoOnWindow())
    await send('Click', [2, 1.2, 3])
    expect(useRailingDraft.getState().points).toEqual(points)
  })

  it('lays nothing once another storey is shown', async () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'up', height: 3 })
    await show(doc)
    await pull()
    await act(async () => useUI.setState({ activeLevelId: 'up' }))
    await advance()
    expect(useGhostMeshes.getState().meshes).toEqual([])
    await send('Move', [3, 0.6, 0.05], { buttons: 1 })
    await act(async () => letGoOnWindow())
    expect(railings()).toEqual([])
  })
})

describe('an edge with no lot behind it', () => {
  let camera!: THREE.Camera
  function Eye() {
    const seen = useThree((s) => s.camera)
    useEffect(() => void (camera = seen), [seen])
    return null
  }
  const look = (from: World, to: World) => {
    camera.up.set(0, 1, 0)
    camera.position.set(...from)
    camera.lookAt(...to)
    camera.updateMatrixWorld()
  }
  async function low(doc: HouseDoc, from: World, to: World, tool: ReactNode = <RailingTool />) {
    useHouse.getState().load(doc)
    await mount(<><GroundCatcher />{tool}<Eye /></>)
    // As when the pointer comes in over the sky: nothing has been under it yet.
    useUI.setState({ pointerWorld: null })
    look(from, to)
  }
  /** its drawn edge at z = 4.3 runs from x = -5.3 to 5.3, 3.2 m up; seen from near its corner and only a little above, the ground behind it is off the lot */
  const ROOF: [World, World] = [[-7, 3.7, 9], [-4, 3.2, 4.3]]
  /** from under the roof's top: nothing but sky behind its edge */
  const UNDER: [World, World] = [[-3, 1.6, 9], [-3, 3.2, 4.3]]
  /** 1.2 m high, up to the lot's far side */
  const atTheEdge = (): HouseDoc => ({ ...emptyDoc(), floors: { p: { ...platform(1.2), nodes: [{ x: -4, z: -12 }, { x: 4, z: -12 }, { x: 4, z: -8 }, { x: -4, z: -8 }] } } })
  const PLATFORM: [World, World] = [[0, 2.4, -5], [0, 1.2, -12]]

  it.each<[string, () => HouseDoc, [World, World], World, [number, number][], World, [number, number][]]>([
    ['a roof’s, seen low and near', withRoof, ROOF, [-4, 3.2, 4.3], [[5.3, 4.3], [-5.3, 4.3]], [-2.5, 3.2, 4.3], [[-4, 4.3], [-2.5, 4.3]]],
    ['a roof’s, from under it', withRoof, UNDER, [-3, 3.2, 4.3], [[5.3, 4.3], [-5.3, 4.3]], [-1.5, 3.2, 4.3], [[-3, 4.3], [-1.5, 4.3]]],
    ['a platform’s at the lot’s side', atTheEdge, PLATFORM, [0, 1.2, -12], [[-4, -12], [4, -12]], [2, 1.2, -12], [[0, -12], [2, -12]]],
  ])('%s: it lights up, a click rails it, a drag lays a piece', async (_, doc, [from, to], at, edge, end, piece) => {
    await low(doc(), from, to)
    await send('Move', at)
    await advance()
    expect((lines.at(-1) as number[][]).map(([x, , z]) => [x, z].map((n) => Math.round(n * 1e3) / 1e3))).toEqual(edge)
    await press(at)
    expect(railings()).toHaveLength(1)
    expect(railings()[0].along).toBeDefined()
    await act(async () => useHouse.getState().load(doc()))
    await press(at, end)
    expect(railings().map(({ nodes }) => rounded(nodes))).toEqual([piece])
  })

  it('a roof’s corner clicked there is as from anywhere: the whole edge from its own storey, a first point from the one on it', async () => {
    await low(withRoof(), ...ROOF)
    await press([-5.3, 3.2, 4.3])
    expect(railings()[0].along).toMatchObject({ kind: 'roof', id: 't' })
    await unmount()
    useUI.setState({ activeLevelId: 'up' })
    await low(withRoof(), ...ROOF)
    await press([-5.3, 3.2, 4.3])
    expect(railings()).toEqual([])
    expect(rounded(useRailingDraft.getState().points)).toEqual([[-5.3, 4.3]])
  })

  it('a press on no edge there does nothing, nor with Ctrl held, and a pull into the sky ends on the lot', async () => {
    await low(withRoof(), ...UNDER)
    await press([-3, 4.6, 4.3])
    await press([-3, 3.2, 4.3], undefined, { ctrlKey: true })
    expect([railings(), useRailingDraft.getState().points]).toEqual([[], []])
    await press([-3, 3.2, 4.3], [-1, 4.9, 4.3], { through: [[-1, 3.2, 4.3]] })
    expect(railings()).toHaveLength(1)
    for (const { x, z } of railings()[0].nodes) expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(12)
  })

  it('a roof’s edge drawn off the lot is not railed from there', async () => {
    const doc = withRoof()
    doc.roofs.t.nodes = [{ x: -5, z: -12 }, { x: 5, z: -12 }, { x: 5, z: -4 }, { x: -5, z: -4 }]
    await low(doc, [0, 4.2, -7], [0, 3.2, -12.3])
    await press([0, 3.2, -12.3])
    await press([0, 3.2, -12.3], [2, 3.2, -12.3])
    expect([railings(), useRailingDraft.getState().points]).toEqual([[], []])
  })

  it('another tool still hears nothing there', async () => {
    await low(withRoof(), ...ROOF, <ColumnTool />)
    useUI.setState({ tool: 'column' })
    await press([-4, 3.2, 4.3])
    await press([-4, 3.2, 4.3], [-2.5, 3.2, 4.3])
    expect(steps()).toBe(0)
  })
})

describe('drawn where it will stand', () => {
  const at = (x: number, z: number, y = 1.2): World => [x, y, z]

  it('a piece pulled from a platform’s corner to the next lies on the edge between them', async () => {
    await show(withRaised())
    await press(at(-7, 6), at(7, 6), { through: [at(0, 6)] })
    await press(at(6.9, 6), at(7, 0), { through: [at(7, 3)] })
    await press(at(-6.8, 0), at(3, 0.1))
    expect(railings().map(({ nodes, base }) => [rounded(nodes), base])).toEqual([[[[-7, 6], [7, 6]], 1.2], [[[7, 6], [7, 0]], 1.2], [[[-7, 0], [3, 0]], 1.2]])
  })

  it('points on a platform are its corners, and what is free on it is under the pointer too', async () => {
    await show(withRaised())
    for (const [x, z] of [[-7, 6], [7, 6], [7, 0]]) await press(at(x, z))
    expect(rounded(useRailingDraft.getState().points)).toEqual([[-7, 6], [7, 6], [7, 0]])
    await act(async () => clearPoints())
    await press(at(-5, 4), undefined, { ctrlKey: true })
    await press(at(5.5, 4), undefined, { ctrlKey: true })
    expect(rounded(useRailingDraft.getState().points)).toEqual([[-5, 4], [5.5, 4]])
    await act(async () => void emitToolKey('Enter'))
    expect(railings()[0].base).toBe(1.2)
  })

  it('a typed length runs along the platform’s edge, and Backspace takes its point back', async () => {
    await show(withRaised())
    await press(at(-7, 6))
    await send('Move', at(7, 6))
    await advance()
    await act(async () => useTypedSizeStore.setState({ text: '2' }))
    await act(async () => void emitToolKey('Enter'))
    expect(rounded(useRailingDraft.getState().points)).toEqual([[-7, 6], [-5, 6]])
    await act(async () => void emitToolKey('Backspace'))
    expect(rounded(useRailingDraft.getState().points)).toEqual([[-7, 6]])
  })

  it.each(['ground', 'up'])('a piece from corner to corner of a flat roof lies on its drawn edge, from the storey %s', async (level) => {
    const doc = withRoof()
    await show(doc, level)
    const { nodes, y } = edgeCandidates(doc, 'ground').find(({ along }) => along.kind === 'roof' && along.edge === 2)!
    const [from, to] = [nodes[0], nodes[nodes.length - 1]]
    await press([from.x, y, from.z], [to.x, y, to.z], { through: [[0, y, from.z]] })
    expect(rounded(railings()[0].nodes)).toEqual(rounded([from, to]))
  })
})

describe('what is under the pointer (SPEC v55 rule 21)', () => {
  const colours = () => new Set(useGhostMeshes.getState().meshes.map((mesh) => `#${(mesh.material as THREE.MeshStandardMaterial).color.getHexString()}`))

  it.each<RailingLook>(['classic', 'steelWood', 'glass', 'plaster', 'plain-bars', 'plain-glass', 'plain-solid', 'plain-screen'])('is %s in its own colours, a little see-through, and lights nothing', async (look) => {
    await open()
    await act(async () => useRailingSettings.setState({ look, height: 1 }))
    const lit = giMeshes(scene()).length
    await send('Down', [-2, 0, -4], { buttons: 1 })
    await send('Move', [2, 0, -4], { buttons: 1 })
    await advance()
    const { meshes } = useGhostMeshes.getState()
    expect(meshes.length).toBeGreaterThan(0)
    expect(colours()).not.toContain(COLOR_POP)
    expect(colours()).not.toContain(COLOR_INVALID)
    for (const { material, castShadow } of meshes) {
      expect((material as THREE.Material).transparent).toBe(true)
      expect(castShadow).toBe(false)
    }
    expect(giMeshes(scene())).toHaveLength(lit)
    expect(glassPanes(scene())).toEqual([])
    await act(async () => void emitToolKey('Escape'))
    await send('Move', [30, 0, 30])
    await advance()
    expect(useGhostMeshes.getState().meshes).toEqual([])
  })

  it('stands along the whole lit edge, and not where one stands already', async () => {
    await open()
    await send('Move', [1, 0, 0.1])
    await advance()
    expect(useGhostMeshes.getState().meshes.length).toBeGreaterThan(0)
    await press([1, 0, 0.1])
    await send('Move', [1.2, 0, 0.1])
    await advance()
    expect(lines.length).toBeGreaterThan(0)
    expect(useGhostMeshes.getState().meshes).toEqual([])
  })
})
