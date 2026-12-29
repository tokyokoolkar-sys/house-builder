// The selected roof's handles: which each style shows in build mode (a side arrow per edge, the top arrow, a
// wedge per edge, a cone's radius arrow), the points in edit mode, and that pulling each one changes what the
// spec says and nothing else, in one undo step.
import { act, type ReactNode } from 'react'
import { Object3D, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MANSARD_BREAK_MAX, MANSARD_BREAK_MIN, MANSARD_OVERHANG_MAX, ROOF_BASE_OFFSET_MAX, ROOF_OVERHANG_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { emptyDoc } from '../../core/doc'
import { OFF_LOT, PULL_STOPPED } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Follower, RoofShape, Selection, Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, arrowStart, dragArrow, pixelsApart, sideView } from '../../scene/arrowTestKit'
import type { Point3 } from '../../scene/arrowMath'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { rect } from '../voids/testDocs'
import { wall } from '../walls/testDocs'
import { apexArrow, radiusArrow, ridgeArrow, sideArrow, thicknessArrow, wedgeArrow } from './arrows'
import { edgeSupports } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { baseOf } from './handles'
import { isStraightRectangle } from './outline'
import { pitchHandles, withPitch } from './pitchHandles'
import { useRoofDraft } from './roofDraft'
import { RoofHandles } from './RoofHandles'

// The label's text is read back from the scene, since there is no page to put it on.
vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: ReactNode }) => <group name="arrow-label" userData={{ text: String(children) }} />,
}))

let rig: Rig

const roof = (patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: rect(-3, -2, 3, 2),
  bulges: [0, 0, 0, 0],
  style: 'flat',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: DEFAULT_FINISH.slopes(true),
  ends: DEFAULT_FINISH.ends(true),
  ...patch,
})
const circle = (nodes: Vec2[], radius: number, patch: Partial<RoofShape> = {}) =>
  roof({ style: 'cone', nodes, bulges: [radius, radius], overhangs: [0.3, 0.3], ...patch })
/** A cone of radius 2 about the origin. */
const cone = (patch: Partial<RoofShape> = {}) => circle([{ x: -2, z: 0 }, { x: 2, z: 0 }], 2, patch)

const justRoof: Selection[] = [{ kind: 'roof', id: 'r' }]

async function open(shape: RoofShape, { editing = false, selected = justRoof }: { editing?: boolean; selected?: Selection[] } = {}) {
  const doc = emptyDoc()
  doc.roofs.r = shape
  doc.roofs.other = { ...shape, id: 'other' }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(selected)
  rig = await mountScene(<RoofHandles />)
}

const arrows = () =>
  rig
    .find((o): o is Object3D => o.name.startsWith('arrow:'))
    .map((o) => o.name.slice('arrow:'.length))
    .sort()
const pointHandles = () => rig.find((o): o is Object3D => o.name.startsWith('roof-handle:')).map((o) => o.name)
const labels = () => rig.find((o): o is Object3D => o.name === 'arrow-label').map((o) => o.userData.text as string)
const stored = () => useHouse.getState().doc.roofs.r
const history = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = (message: string) => useUI.getState().toasts.filter((toast) => toast.message === message)

/** Drags an arrow, then lets the scene catch up with the commit, so the next one starts from where the arrow now is. */
async function pull(name: string, by: World[]) {
  await dragArrow(rig, name, by)
  await act(async () => {})
}
const release = async (at: World) => {
  await rig.send('Up', at)
  window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
  await act(async () => {})
}

const SIDES = ['side:0', 'side:1', 'side:2', 'side:3']
const WEDGES = ['wedge:0', 'wedge:1', 'wedge:2', 'wedge:3']

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useRoofDraft.setState({ edit: null, selectedEdge: null })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the handles of a selected roof in build mode', () => {
  it('gives a flat roof a side arrow and a wedge per edge and one top arrow, and nothing else', async () => {
    await open(roof())
    expect(arrows()).toEqual(['above', ...SIDES, 'top', ...WEDGES])
    expect(pointHandles()).toEqual([])
  })

  it('gives a gable the same and, since v49 (round 2 Q6), a pitch handle on each slope; no single ridge or eave handle', async () => {
    await open(roof({ style: 'gable' }))
    expect(arrows()).toEqual(['above', 'pitch:a', 'pitch:b', ...SIDES, 'top', ...WEDGES])
    expect(pointHandles()).toEqual([])
  })

  it('gives a cone a radius arrow, the top arrow and one wedge, and no side arrows', async () => {
    await open(cone())
    expect(arrows()).toEqual(['above', 'radius', 'top', 'wedge:0'])
  })

  it('leaves the wedge out of an edge shorter than 1.5 m, and keeps its side arrow', async () => {
    // 6 m long and 1.2 m deep: the two ends are short.
    await open(roof({ nodes: rect(-3, -0.6, 3, 0.6) }))
    expect(arrows()).toEqual(['above', ...SIDES, 'top', 'wedge:0', 'wedge:2'])
  })

  it('gives a roof of two curved edges no side arrows, but the rest', async () => {
    await open(roof({ nodes: [{ x: -2, z: 0 }, { x: 2, z: 0 }], bulges: [2, 2], overhangs: [0.3, 0.3] }))
    expect(arrows()).toEqual(['above', 'top', 'wedge:0', 'wedge:1'])
  })

  it('shows nothing with two roofs selected, and nothing with none', async () => {
    await open(roof(), { selected: [{ kind: 'roof', id: 'r' }, { kind: 'roof', id: 'other' }] })
    expect([arrows(), pointHandles()]).toEqual([[], []])
    await act(async () => useUI.getState().setSelected([]))
    expect([arrows(), pointHandles()]).toEqual([[], []])
  })

  it('follows the selection from one roof to another', async () => {
    await open(roof())
    await act(async () => useUI.getState().setSelection({ kind: 'roof', id: 'other' }))
    expect(arrows()).toEqual(['above', ...SIDES, 'top', ...WEDGES])
  })
})

describe('a selected roof in edit mode', () => {
  it('shows the corner points and the bend points of a flat roof, and no arrows', async () => {
    await open(roof(), { editing: true })
    const handles = pointHandles()
    expect(handles.filter((n) => n.startsWith('roof-handle:node:'))).toHaveLength(4)
    expect(handles.filter((n) => n.startsWith('roof-handle:edge:'))).toHaveLength(4)
    expect(arrows()).toEqual([])
  })

  it('gives a gable its points but no bend spheres, and no arrows', async () => {
    await open(roof({ style: 'gable' }), { editing: true })
    expect(pointHandles().sort()).toEqual(['roof-handle:node:0', 'roof-handle:node:1', 'roof-handle:node:2', 'roof-handle:node:3'])
    expect(arrows()).toEqual([])
  })

  it('gives a cone its points and no arrows', async () => {
    await open(cone(), { editing: true })
    expect(arrows()).toEqual([])
    expect(pointHandles().length).toBeGreaterThan(0)
  })

  it('swaps the arrows for the points as edit mode is switched on, and back', async () => {
    await open(roof())
    await act(async () => useUI.getState().setEditing(true))
    expect([arrows().length, pointHandles().length]).toEqual([0, 8])
    await act(async () => useUI.getState().setEditing(false))
    expect([arrows().length, pointHandles().length]).toEqual([10, 0])
  })
})

describe('pulling a side arrow', () => {
  // The test camera looks straight down from 20 m: about 3 px a metre, so a drag must travel past 1 m to
  // count as one. Each pull here goes out far and comes back to the length it means.
  it('moves that edge parallel to itself, its neighbours following, in one undo step named "Resize roof"', async () => {
    await open(roof())
    await pull('side:0', [[0, 0, -3], [0, 0, -1]])
    expect(stored().nodes).toEqual(rect(-3, -3, 3, 2))
    expect(stored()).toMatchObject({ bulges: [0, 0, 0, 0], overhangs: [0.3, 0.3, 0.3, 0.3], style: 'flat' })
    expect(history()).toEqual(['Resize roof'])
    useHouse.getState().undo()
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
  })

  it.each<[number, World[], Vec2[]]>([
    [1, [[3, 0, 0], [1, 0, 0]], rect(-3, -2, 4, 2)],
    [2, [[0, 0, 3], [0, 0, 1]], rect(-3, -2, 3, 3)],
    [3, [[-3, 0, 0], [-1, 0, 0]], rect(-4, -2, 3, 2)],
  ])("pulls edge %i out through its own arrow", async (edge, by, expected) => {
    await open(roof())
    await pull(`side:${edge}`, by)
    expect(stored().nodes).toEqual(expected)
    expect(history()).toEqual(['Resize roof'])
  })

  it('shrinks it when pulled the other way', async () => {
    await open(roof())
    await pull('side:2', [[0, 0, -3], [0, 0, -1]])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 1))
  })

  it('snaps to 0.05 m', async () => {
    await open(roof())
    await pull('side:0', [[0, 0, -3], [0, 0, -1.03]])
    expect(stored().nodes[0].z).toBe(-3.05)
  })

  it('keeps a gable a rectangle by itself', async () => {
    await open(roof({ style: 'gable' }))
    await pull('side:1', [[3, 0, 0], [1.35, 0, 0]])
    expect(stored().nodes).toEqual(rect(-3, -2, 4.35, 2))
    expect(isStraightRectangle(stored().nodes, stored().bulges)).toBe(true)
    expect(stored().style).toBe('gable')
    expect(history()).toEqual(['Resize roof'])
  })

  it("remembers the edge for the card's Overhang field, as the overhang arrow did", async () => {
    await open(roof())
    await pull('side:2', [[0, 0, 3], [0, 0, 1]])
    expect(useRoofDraft.getState().selectedEdge).toEqual({ roofId: 'r', index: 2 })
  })

  it('shows the roof as pulled while held, and the pull in its label, and commits nothing yet', async () => {
    await open(roof())
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    await rig.send('Move', [from[0], from[1], from[2] - 1], 1)
    expect(useRoofDraft.getState().edit?.roof.nodes).toEqual(rect(-3, -3, 3, 2))
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
    expect(history()).toEqual([])
    expect(labels()).toEqual(['+1 m'])
    await release([from[0], from[1], from[2] - 1])
    expect(labels()).toEqual([])
  })

  it('gives a held pull up on Escape, with no commit and the roof as it was', async () => {
    await open(roof())
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    expect(useRoofDraft.getState().edit).not.toBeNull()
    await act(async () => void emitToolKey('Escape'))
    expect(useRoofDraft.getState().edit).toBeNull()
    await release([from[0], from[1], from[2] - 3])
    expect(history()).toEqual([])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
  })

  it('stops at the last outline whose sides are long enough, saying so once', async () => {
    await open(roof())
    // Pulling the top in (the pointer moves +z) until the sides would be shorter than 0.1 m: 3.9 m of 4.
    await pull('side:0', [[0, 0, 3], [0, 0, 6]])
    expect(stored().nodes).toEqual(rect(-3, 1.9, 3, 2))
    expect(toasts(PULL_STOPPED)).toHaveLength(1)
    expect(history()).toEqual(['Resize roof'])
  })

  it('stops at the edge of the lot, saying so once', async () => {
    await open(roof({ nodes: rect(8, -2, 11.5, 2) }))
    await pull('side:1', [[2.5, 0, 0], [1, 0, 0]])
    // 0.5 m takes the edge to x = 12, the lot's edge.
    expect(stored().nodes).toEqual(rect(8, -2, 12, 2))
    expect(toasts(OFF_LOT)).toHaveLength(1)
  })

  it('commits nothing for a click, or a pull let go where it began', async () => {
    await open(roof())
    await pull('side:0', [])
    await pull('side:0', [[0, 0, -3], [0, 0, 0]])
    expect(history()).toEqual([])
    expect(useRoofDraft.getState().edit).toBeNull()
  })

  it('keeps each edge its own overhang and bend', async () => {
    await open(roof({ overhangs: [0.1, 0.5, 0.8, 0.2], bulges: [0, 0.4, 0, -0.3] }))
    await pull('side:1', [[3, 0, 0], [1, 0, 0]])
    expect(stored().nodes).toEqual(rect(-3, -2, 4, 2))
    expect(stored().overhangs).toEqual([0.1, 0.5, 0.8, 0.2])
    expect(stored().bulges).toEqual([0, 0.4, 0, -0.3])
  })
})

describe('pulling a wedge', () => {
  it("changes that edge's overhang and no other, in one undo step, and remembers the edge for the card", async () => {
    await open(roof())
    // Pull past the wedge's own limit.
    await pull('wedge:0', [[0, 0, -3]])
    expect(stored().overhangs).toEqual([ROOF_OVERHANG_MAX, 0.3, 0.3, 0.3])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
    expect(history()).toEqual(['Change roof overhang'])
    expect(useRoofDraft.getState().selectedEdge).toEqual({ roofId: 'r', index: 0 })
    useHouse.getState().undo()
    expect(stored().overhangs).toEqual([0.3, 0.3, 0.3, 0.3])
  })

  it('snaps to 0.05 m and can be drawn in to nothing', async () => {
    await open(roof())
    await pull('wedge:1', [[3, 0, 0], [0.2, 0, 0]])
    expect(stored().overhangs[1]).toBe(0.5)
    await pull('wedge:1', [[-3, 0, 0], [-4, 0, 0]])
    expect(stored().overhangs[1]).toBe(0)
  })

  it("moves every edge's overhang together on a cone", async () => {
    await open(cone())
    await pull('wedge:0', [[-3, 0, -3], [-4, 0, -4]])
    expect(stored().overhangs).toEqual([ROOF_OVERHANG_MAX, ROOF_OVERHANG_MAX])
    expect(history()).toEqual(['Change roof overhang'])
  })

  it('reads the overhang while held', async () => {
    await open(roof())
    const from = arrowCentre(rig, 'wedge:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    await rig.send('Move', [from[0], from[1], from[2] - 0.2], 1)
    expect(labels()).toEqual(['0.50 m'])
    await release([from[0], from[1], from[2] - 0.2])
  })

  it("on a mansard stops at a mansard's own limit, and reads that while held (SPEC v17 rule 11)", async () => {
    await open(roof({ style: 'mansard', pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 30, breakHeight: 1.2, overhangs: [0, 0, 0, 0] }))
    const from = arrowCentre(rig, 'wedge:0')!
    const out: World = [from[0], from[1], from[2] - 3]
    await rig.send('Down', from, 1)
    await rig.send('Move', out, 1)
    expect(labels()).toEqual(['0.10 m'])
    await release(out)
    expect(stored().overhangs).toEqual([MANSARD_OVERHANG_MAX, 0, 0, 0])
  })
})

describe('pulling the top arrow', () => {
  /** Looks from the side, so that up is up on the screen and a vertical arrow can be pulled. */
  const aside = (y: number) => sideView(rig, [0, y, 0])
  const gable = (patch: Partial<RoofShape> = {}) => roof({ style: 'gable', pitchDeg: 30, pitchDegB: 40, ...patch })

  it('steepens both slopes of a gable by the same number of degrees, in one undo step', async () => {
    await open(gable())
    aside(4.5)
    // Up half a metre, as the pointer asks; the pitches move together, in whole degrees.
    await pull('top', [[0, 1, 0], [0, 0.5, 0]])
    const shift = stored().pitchDeg - 30
    expect(shift).toBeGreaterThan(0)
    expect(Number.isInteger(shift)).toBe(true)
    expect(stored().pitchDegB).toBe(40 + shift)
    expect(history()).toEqual(['Change roof pitch'])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
    await act(async () => useHouse.getState().undo())
    expect([stored().pitchDeg, stored().pitchDegB]).toEqual([30, 40])
  })

  it('stops when either slope would leave the pitches a roof may have', async () => {
    await open(gable())
    aside(4.5)
    await pull('top', [[0, 1, 0], [0, 6, 0]])
    // The steeper slope, B, stops at 60°, and A goes with it.
    expect([stored().pitchDeg, stored().pitchDegB]).toEqual([50, 60])
    await act(async () => useHouse.getState().undo())
    await pull('top', [[0, -1, 0], [0, -6, 0]])
    expect([stored().pitchDeg, stored().pitchDegB]).toEqual([ROOF_PITCH_MIN, ROOF_PITCH_MIN + 10])
  })

  it('reads both new pitches while held', async () => {
    await open(gable())
    aside(4.5)
    const from = arrowCentre(rig, 'top')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1] + 6, from[2]], 1)
    expect(labels()).toEqual(['50° / 60°'])
    await release([from[0], from[1] + 6, from[2]])
  })

  it("changes a flat roof's thickness, and reads it while held", async () => {
    await open(roof())
    aside(3.2)
    const from = arrowCentre(rig, 'top')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1] + 1, from[2]], 1)
    await rig.send('Move', [from[0], from[1] + 0.1, from[2]], 1)
    expect(labels()).toEqual(['0.30 m'])
    await release([from[0], from[1] + 0.1, from[2]])
    expect(stored().slabThickness).toBe(0.3)
    expect(history()).toEqual(['Change roof thickness'])
  })

  it("keeps a flat roof's thickness between 0.1 and 0.5 m", async () => {
    await open(roof())
    aside(3.2)
    await pull('top', [[0, 1, 0], [0, 5, 0]])
    expect(stored().slabThickness).toBe(0.5)
    await act(async () => useHouse.getState().undo())
    await pull('top', [[0, -0.5, 0], [0, -5, 0]])
    expect(stored().slabThickness).toBe(0.1)
  })

  it("changes a cone's pitch from its apex, both slopes together", async () => {
    await open(cone())
    aside(4.6)
    await pull('top', [[0, 1, 0], [0, 1, 0]])
    expect(stored().pitchDeg).toBeGreaterThan(35)
    expect(stored().pitchDegB).toBe(stored().pitchDeg)
    expect(history()).toEqual(['Change roof pitch'])
  })

  it("leaves the roof's overhangs and outline alone", async () => {
    await open(gable({ overhangs: [0.1, 0.5, 0.8, 0.2] }))
    aside(4.5)
    await pull('top', [[0, 1, 0], [0, 0.5, 0]])
    expect(stored().overhangs).toEqual([0.1, 0.5, 0.8, 0.2])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
  })
})

describe("pulling a cone's radius arrow", () => {
  /** The arrow points 27° round from +x toward +z, out from the circle's middle, straight across from the wedge. */
  const toward = (27 * Math.PI) / 180
  const along = (metres: number): World => [metres * Math.cos(toward), 0, metres * Math.sin(toward)]

  it('moves every node out from the centre and scales every bulge, in one undo step named "Resize roof"', async () => {
    await open(cone())
    await pull('radius', [along(3), along(1)])
    expect(stored().nodes).toEqual([{ x: -3, z: 0 }, { x: 3, z: 0 }])
    expect(stored().bulges).toEqual([3, 3])
    expect(stored().style).toBe('cone')
    expect(history()).toEqual(['Resize roof'])
    useHouse.getState().undo()
    expect(stored().nodes).toEqual([{ x: -2, z: 0 }, { x: 2, z: 0 }])
  })

  it('shrinks it, but not below a radius of 0.5 m', async () => {
    await open(cone())
    await pull('radius', [along(-1), along(-6)])
    expect(stored().nodes).toEqual([{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }])
    expect(stored().bulges).toEqual([0.5, 0.5])
  })

  it('stops at the lot, saying so once', async () => {
    await open(circle([{ x: 5, z: 0 }, { x: 9, z: 0 }], 2))
    await pull('radius', [along(4)])
    // The circle is about x = 7: 3 m takes its right node to the lot's edge at 12, the left one to 2.
    expect(stored().nodes).toEqual([{ x: 2, z: 0 }, { x: 12, z: 0 }])
    expect(stored().bulges).toEqual([5, 5])
    expect(toasts(OFF_LOT)).toHaveLength(1)
  })

  it('reads the new radius while held', async () => {
    await open(cone())
    const from = arrowCentre(rig, 'radius')!
    const to = (metres: number): World => [from[0] + along(metres)[0], from[1], from[2] + along(metres)[2]]
    await rig.send('Down', from, 1)
    await rig.send('Move', to(3), 1)
    await rig.send('Move', to(1), 1)
    expect(labels()).toEqual(['Radius 3 m'])
    await release(to(1))
  })

  it("changes only the circle, not the cone's pitch or overhang", async () => {
    await open(cone({ pitchDeg: 40, pitchDegB: 40, overhangs: [0.6, 0.6] }))
    await pull('radius', [along(3), along(1)])
    expect(stored()).toMatchObject({ pitchDeg: 40, overhangs: [0.6, 0.6], baseOffset: 0 })
  })
})

describe('a held drag that an undo lands under', () => {
  /** Something else is changed first, as its own undo step: the other roof's pitch. */
  const unrelated = () => act(async () => useHouse.getState().commit('Change roof pitch', (draft) => void (draft.roofs.other.pitchDeg = 40)))
  const future = () => useHouse.getState().future.map((entry) => entry.label)

  it('is given up on release by a point, and the redo is kept', async () => {
    await open(roof(), { editing: true })
    await unrelated()
    const [handle] = rig.find((o): o is Object3D => o.name === 'roof-handle:node:0')
    const from = handle.getWorldPosition(new Vector3()).toArray() as World
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] - 2, from[1], from[2] - 2], 1)
    expect(useRoofDraft.getState().edit).not.toBeNull()
    await act(async () => useHouse.getState().undo())
    await release([from[0] - 2, from[1], from[2] - 2])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
    expect(useRoofDraft.getState().edit).toBeNull()
    expect(history()).toEqual([])
    expect(future()).toEqual(['Change roof pitch'])
  })

  it('is given up on release by a side arrow, and the redo is kept', async () => {
    await open(roof())
    await unrelated()
    const from = arrowCentre(rig, 'side:0')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1], from[2] - 3], 1)
    await act(async () => useHouse.getState().undo())
    await release([from[0], from[1], from[2] - 3])
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
    expect(useRoofDraft.getState().edit).toBeNull()
    expect(future()).toEqual(['Change roof pitch'])
  })
})

describe('the room each handle keeps from the roof', () => {
  // 14 px on screen from the point of the roof each handle belongs to (arrows.ts): its eave, its circle or its top.
  const world = ({ x, y, z }: Point3): World => [x, y, z]
  const gapOf = (name: string, from: Point3) => pixelsApart(rig, world(from), arrowStart(rig, name)!)

  it.each([
    ['flat roof', roof()],
    ['gable', roof({ style: 'gable' })],
  ])("starts a %s's side arrows and wedges 14 px out from its eave", async (_kind, shape) => {
    await open(shape)
    // The test camera looks straight down, so the flat handles show at their full length once a frame sizes them.
    await rig.frame()
    const { doc } = useHouse.getState()
    const base = baseOf(shape, doc)
    const supports = edgeSupports(doc, shape)
    for (const i of [0, 1, 2, 3]) {
      expect(gapOf(`side:${i}`, sideArrow(shape, i, base, supports[i])!.at)).toBeCloseTo(14, 6)
      expect(gapOf(`wedge:${i}`, wedgeArrow(shape, i, base, supports[i])!.at)).toBeCloseTo(14, 6)
    }
  })

  // R2: on 0.30 walls a pitched roof is built on their outer faces, and its arrows stand on that roof (SPEC R2 rule P1).
  async function openOn(shape: RoofShape, thickness: number) {
    const doc = emptyDoc()
    shape.nodes.forEach((a, i) => {
      const b = shape.nodes[(i + 1) % shape.nodes.length]
      const finish = { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() }
      doc.walls['w' + i] = { id: 'w' + i, levelId: 'ground', a: { ...a }, b: { ...b }, bulge: shape.bulges[i] ?? 0, thickness, finish } as Wall
    })
    doc.roofs.r = shape
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
    useUI.getState().setSelected(justRoof)
    rig = await mountScene(<RoofHandles />)
  }

  it.each([
    ['gable', roof({ style: 'gable' })],
    ['hip', roof({ style: 'hip' })],
  ])("starts a %s's side arrows and wedges 14 px out from its eave over 0.30 walls, the wall faces' eave", async (_kind, shape) => {
    await openOn(shape, 0.3)
    await rig.frame()
    const { doc } = useHouse.getState()
    const base = baseOf(shape, doc)
    const faces = pitchedEdgeFaces(doc, shape)
    for (const i of [0, 1, 2, 3]) {
      expect(faces[i].outer).toBeCloseTo(0.15, 9)
      expect(gapOf(`side:${i}`, sideArrow(shape, i, base, faces[i].outer, faces)!.at)).toBeCloseTo(14, 6)
      expect(gapOf(`wedge:${i}`, wedgeArrow(shape, i, base, faces[i].outer, faces)!.at)).toBeCloseTo(14, 6)
    }
    // Not where plain walls would put them.
    expect(sideArrow(shape, 0, base, faces[0].outer, faces)!.at).not.toEqual(sideArrow(shape, 0, base)!.at)
  })

  it.each([
    ['gable', roof({ style: 'gable' })],
    ['cone', cone()],
  ])("starts a %s's top arrow 14 px above its top over 0.30 walls", async (_kind, shape) => {
    await openOn(shape, 0.3)
    const { doc } = useHouse.getState()
    const base = baseOf(shape, doc)
    const faces = pitchedEdgeFaces(doc, shape)
    const { at } = (ridgeArrow(shape, base, faces) ?? apexArrow(shape, base, faces))!
    expect(at.y).not.toBeCloseTo((ridgeArrow(shape, base) ?? apexArrow(shape, base))!.at.y, 6)
    sideView(rig, world(at))
    await rig.frame()
    expect(gapOf('top', at)).toBeCloseTo(14, 6)
  })

  it("starts a cone's radius arrow and its wedge 14 px out from its circle", async () => {
    const shape = cone()
    await open(shape)
    await rig.frame()
    const base = baseOf(shape, useHouse.getState().doc)
    expect(gapOf('radius', radiusArrow(shape, base)!.at)).toBeCloseTo(14, 6)
    expect(gapOf('wedge:0', wedgeArrow(shape, 0, base)!.at)).toBeCloseTo(14, 6)
  })

  it.each([
    ['flat roof', roof()],
    ['gable', roof({ style: 'gable' })],
    ['cone', cone()],
  ])("starts a %s's top arrow 14 px above its top", async (_kind, shape) => {
    await open(shape)
    const base = baseOf(shape, useHouse.getState().doc)
    const { at } = (ridgeArrow(shape, base) ?? apexArrow(shape, base) ?? thicknessArrow(shape, base))!
    // From the side, where an upright arrow shows at its full length.
    sideView(rig, world(at))
    await rig.frame()
    expect(gapOf('top', at)).toBeCloseTo(14, 6)
  })
})

describe('v49: the pitch handles (round 2 Q6, round 3 Q5)', () => {
  const aside = (y: number) => sideView(rig, [0, y, 0])
  const gable = (patch: Partial<RoofShape> = {}) => roof({ style: 'gable', pitchDeg: 30, pitchDegB: 40, ...patch })
  /** A 6 × 4 room under the roof, its walls on the roof's lines, and the house loaded as it is. */
  async function openHouse(doc: ReturnType<typeof emptyDoc>, { editing = false } = {}) {
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', editing, activeLevelId: 'ground', toasts: [] })
    useUI.getState().setSelected(justRoof)
    rig = await mountScene(<RoofHandles />)
  }
  const roomHouse = (follower: Follower | null, shape: RoofShape) => {
    const doc = emptyDoc()
    const corners = rect(-3, -2, 3, 2)
    corners.forEach((a, i) => {
      const id = `w${i}`
      doc.walls[id] = { id, levelId: 'ground', a, b: corners[(i + 1) % 4], bulge: 0, thickness: 0.15, height: 2.8, finish: DEFAULT_FINISH.wall(), sides: {} } as unknown as Wall
    })
    doc.roofs.r = follower ? { ...shape, follower: follower.id } : shape
    if (follower) doc.followers = { [follower.id]: follower }
    return doc
  }

  it('lifts one slope of a gable, the other kept, in whole degrees and one undo step', async () => {
    await open(gable())
    aside(4.5)
    const before = arrowCentre(rig, 'pitch:b')
    await pull('pitch:a', [[0, 1, 0], [0, 0.5, 0]])
    expect(stored().pitchDeg).toBeGreaterThan(30)
    expect(Number.isInteger(stored().pitchDeg)).toBe(true)
    expect(stored().pitchDegB).toBe(40)
    expect(stored().nodes).toEqual(rect(-3, -2, 3, 2))
    expect(history()).toEqual(['Change roof pitch'])
    await act(async () => useHouse.getState().undo())
    expect([stored().pitchDeg, stored().pitchDegB]).toEqual([30, 40])
    expect(arrowCentre(rig, 'pitch:b')).toEqual(before)
  })

  it('reads whole degrees while held', async () => {
    await open(gable())
    aside(4.5)
    const from = arrowCentre(rig, 'pitch:b')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1] + 1, from[2]], 1)
    await rig.send('Move', [from[0], from[1] + 0.3, from[2]], 1)
    const [label] = labels()
    expect(label).toMatch(/^\d+°$/)
    expect(Number(label.slice(0, -1))).toBeGreaterThan(40)
    await release([from[0], from[1] + 0.3, from[2]])
    expect(labels()).toEqual([])
  })

  it("stops at its own field's limit: 60 on a gable's slope, 75 on a mansard's lower slope", async () => {
    await open(gable())
    aside(4.5)
    await pull('pitch:a', [[0, 1, 0], [0, 9, 0]])
    expect([stored().pitchDeg, stored().pitchDegB]).toEqual([60, 40])
    await act(async () => useHouse.getState().undo())
    await pull('pitch:a', [[0, -1, 0], [0, -9, 0]])
    expect(stored().pitchDeg).toBe(ROOF_PITCH_MIN)
    await rig.unmount()
    await open(roof({ style: 'mansard', pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 30, breakHeight: 1.2, overhangs: [0.1, 0.1, 0.1, 0.1] }))
    aside(4)
    expect(arrows().filter((name) => name.startsWith('pitch:'))).toEqual(['pitch:lower', 'pitch:upper'])
    await pull('pitch:lower', [[0, 1, 0], [0, 9, 0]])
    expect(stored()).toMatchObject({ pitchDeg: 75, pitchDegB: 75, pitchDegUpper: 30 })
  })

  it('keeps a ball held while its slope narrows under MIN_REACH, and commits the drag once', async () => {
    // A mansard broken high: its upper slope's ball is there at 60 and gone at the lowest (shallower, less of it up the slope).
    const shape = roof({ style: 'mansard', pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 60, breakHeight: 4.3, overhangs: [0.1, 0.1, 0.1, 0.1] })
    const kindsAt = (pitch: number) => pitchHandles(withPitch(shape, 'upper', pitch), 2.8).map((handle) => handle.kind)
    expect(kindsAt(60)).toContain('upper')
    expect(kindsAt(ROOF_PITCH_MIN)).not.toContain('upper')
    await open(shape)
    aside(4)
    await pull('pitch:upper', [[0, -1, 0], [0, -9, 0]])
    expect(stored()).toMatchObject({ pitchDeg: 70, pitchDegUpper: ROOF_PITCH_MIN })
    expect(history()).toEqual(['Change roof pitch'])
    expect(useRoofDraft.getState().edit).toBeNull()
    expect(arrows()).not.toContain('pitch:upper')
  })

  it("on a roof following a room: its pitch handles, top arrow and wedges, no side arrows; in edit mode no points; a pull that stays", async () => {
    const shape = gable()
    const follower = { id: 'f', source: 'ground', pair: 'room-roof', side: 'left', room: [0, 1, 2, 3].map((i) => ({ id: `w${i}`, side: 'left' })), style: 'gable' } as unknown as Follower
    await openHouse(roomHouse(follower, shape))
    expect(arrows()).toEqual(['above', 'pitch:a', 'pitch:b', 'top', ...WEDGES])
    aside(4.5)
    await pull('pitch:b', [[0, 1, 0], [0, 0.5, 0]])
    expect(stored().pitchDegB).toBeGreaterThan(40)
    expect(stored().pitchDeg).toBe(30)
    expect(stored().follower).toBe('f')
    expect(history()).toEqual(['Change roof pitch'])
    await rig.unmount()
    await openHouse(roomHouse(follower, shape), { editing: true })
    expect(pointHandles()).toEqual([])
    expect(arrows()).toEqual([])
  })

  it("on a roof following a floor: its pitch handles and top arrow only (its follower sets one overhang all round); none on a wall's canopy", async () => {
    const floorRoof = { id: 'g', source: 'fl', pair: 'floor-roof', style: 'gable' } as unknown as Follower
    const deck = roomHouse(floorRoof, gable())
    deck.floors.fl = { id: 'fl', levelId: 'ground', nodes: rect(-3, -2, 3, 2), finish: DEFAULT_FINISH.floor('deck'), height: 0.3, sideFinish: DEFAULT_FINISH.wall() }
    await openHouse(deck)
    expect(stored().follower).toBe('g')
    expect(arrows()).toEqual(['above', 'pitch:a', 'pitch:b', 'top'])
    await rig.unmount()
    const canopy = { id: 'c', source: 'w0', pair: 'wall-roof', side: 'right', depth: 1 } as unknown as Follower
    await openHouse(roomHouse(canopy, roof()))
    expect(arrows()).toEqual([])
  })
})

describe('v49: an edge stopped at a taller wall (round 2 Q5)', () => {
  it('has no side arrow and no wedge there; the other edges keep theirs', async () => {
    const doc = emptyDoc()
    doc.levels = [...doc.levels, { id: 'l1', height: 2.8 }]
    doc.walls.up = { ...wall('up', [3, -2, 3, 2]), levelId: 'l1' }
    doc.roofs.r = roof({ style: 'gable' })
    expect(pitchedEdgeFaces(doc, doc.roofs.r).map((face) => face.stop ?? null)).toEqual([null, -0.075, null, null])
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
    useUI.getState().setSelected(justRoof)
    rig = await mountScene(<RoofHandles />)
    expect(arrows()).toEqual(['above', 'pitch:a', 'pitch:b', 'side:0', 'side:2', 'side:3', 'top', 'wedge:0', 'wedge:2', 'wedge:3'])
  })
})

describe('v57: how high a roof stands above its walls, and a mansard’s break (SPEC v57 rule 16)', () => {
  const mansard = (patch: Partial<RoofShape> = {}) => roof({ style: 'mansard', pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 30, breakHeight: 1.2, overhangs: [0.1, 0.1, 0.1, 0.1], ...patch })
  const aside = (y = 3) => sideView(rig, [0, y, 0])
  const drawn = (name: string) => {
    const [hit] = rig.find((o): o is Object3D => o.name === `arrow:${name}`)
    for (let o: Object3D | null = hit; o; o = o.parent) if (!o.visible) return false
    return hit !== undefined
  }

  it.each<[string, () => RoofShape]>([
    ['flat', () => roof()],
    ['gable', () => roof({ style: 'gable' })],
    ['shed', () => roof({ style: 'shed' })],
    ['hip', () => roof({ style: 'hip' })],
    ['butterfly', () => roof({ style: 'butterfly' })],
    ['mansard', () => mansard()],
    ['cone', () => cone()],
  ])('lifts a %s roof with the pointer, in one undo step named as the field’s', async (_, make) => {
    await open(make())
    aside()
    const before = arrowCentre(rig, 'above')!
    await pull('above', [[0, 1, 0], [0, 0.42, 0]])
    expect(stored().baseOffset).toBe(0.4)
    expect(arrowCentre(rig, 'above')![1] - before[1]).toBeCloseTo(0.4, 6)
    expect(history()).toEqual(['Change roof above walls'])
    await act(async () => useHouse.getState().undo())
    expect(stored()).toEqual(make())
  })

  it('stops a metre above and under the walls, as the field does, and nothing changes let go where it began', async () => {
    await open(roof())
    aside()
    await pull('above', [[0, 1, 0], [0, 4, 0]])
    expect(stored().baseOffset).toBe(ROOF_BASE_OFFSET_MAX)
    await pull('above', [[0, -1, 0], [0, -4, 0]])
    expect(stored().baseOffset).toBe(-ROOF_BASE_OFFSET_MAX)
    const steps = history().length
    await pull('above', [[0, 1, 0], [0, 0, 0]])
    expect(history()).toHaveLength(steps)
  })

  it('stays on a roof that follows its room', async () => {
    const doc = emptyDoc()
    rect(-3, -2, 3, 2).forEach((a, i, corners) => {
      doc.walls[`w${i}`] = { ...wall(`w${i}`, [a.x, a.z, corners[(i + 1) % 4].x, corners[(i + 1) % 4].z]), levelId: 'ground' }
    })
    doc.followers = { f: { id: 'f', source: 'ground', pair: 'room-roof', side: 'left', room: [0, 1, 2, 3].map((i) => ({ id: `w${i}`, side: 'left' })), style: 'gable' } as unknown as Follower }
    doc.roofs.r = roof({ style: 'gable', follower: 'f' })
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
    useUI.getState().setSelected(justRoof)
    rig = await mountScene(<RoofHandles />)
    aside()
    await pull('above', [[0, 1, 0], [0, 0.5, 0]])
    // The next commit settles the follower again.
    await act(async () => useHouse.getState().commit('Something else', (draft) => void (draft.walls.w0.height = 3)))
    expect(stored()).toMatchObject({ follower: 'f', baseOffset: 0.5 })
  })

  it('a break follows the pointer and stops at its field’s limits, one undo step each', async () => {
    await open(mansard())
    expect(arrows()).toContain('break')
    aside(4)
    const before = arrowCentre(rig, 'break')!
    await pull('break', [[0, 1, 0], [0, 0.4, 0]])
    expect(stored().breakHeight).toBe(1.6)
    expect(arrowCentre(rig, 'break')![1] - before[1]).toBeCloseTo(0.4, 6)
    expect(history()).toEqual(['Change roof break'])
    await act(async () => useHouse.getState().undo())
    await pull('break', [[0, 1, 0], [0, 9, 0]])
    expect(stored().breakHeight).toBe(MANSARD_BREAK_MAX)
    await act(async () => useHouse.getState().undo())
    await pull('break', [[0, -1, 0], [0, -9, 0]])
    expect(stored().breakHeight).toBe(MANSARD_BREAK_MIN)
  })

  it('a break set higher than the roof goes has its arrow at the roof’s end, and comes down from there', async () => {
    await open(mansard({ nodes: rect(-1, -1, 1, 1), breakHeight: 6 }))
    aside(4)
    const at = arrowCentre(rig, 'break')!
    await pull('break', [[0, 1, 0], [0, 0, 0]])
    expect(history()).toEqual([])
    await pull('break', [[0, -1, 0], [0, -0.5, 0]])
    // 2 m wide at 70 degrees ends about 3 m up: half a metre under that, not under 6 m.
    expect(stored().breakHeight).toBeGreaterThan(2)
    expect(stored().breakHeight).toBeLessThan(3)
    expect(at[1] - arrowCentre(rig, 'break')![1]).toBeCloseTo(0.5, 1)
  })

  it('a narrow shed or butterfly still has a ball for each slope', async () => {
    await open(roof({ style: 'shed', nodes: rect(-3, -0.2, 3, 0.2), overhangs: [0, 0, 0, 0], pitchDeg: 10 }))
    expect(arrows()).toContain('pitch:a')
    await rig.unmount()
    await open(roof({ style: 'butterfly', nodes: rect(-3, -0.3, 3, 0.3), overhangs: [0, 0, 0, 0], pitchDeg: 10, pitchDegB: 10 }))
    expect(arrows()).toEqual(expect.arrayContaining(['pitch:a', 'pitch:b']))
  })

  it('in the crowd what was there before stays, and the two new ones wait when they come too close', async () => {
    await open(mansard({ nodes: rect(-6, -5, 6, 5) }))
    const [x, y, z] = arrowCentre(rig, 'break')!
    // From right over it, and near, for the rig's screen is 100 px wide.
    rig.camera().position.set(x, y + 0.7, z)
    rig.camera().up.set(0, 0, -1)
    rig.camera().lookAt(x, y, z)
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(['pitch:lower', 'break', 'above'].map(drawn)).toEqual([true, true, true])
    // From far off everything of it is within a few pixels.
    rig.camera().position.set(0, 400, 0)
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(arrows().filter((name) => !drawn(name))).toEqual(['above', 'break'])
  })

  it('no arrow on a locked or a hidden roof', async () => {
    await open(mansard({ locked: true }))
    expect(arrows()).toEqual([])
    await rig.unmount()
    await open(mansard({ hidden: true }))
    expect(arrows()).toEqual([])
  })
})
