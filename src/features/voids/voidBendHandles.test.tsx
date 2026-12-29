// v39 (SPEC v39 rules 3 and 4) in a scene: bending a selected void's edges in edit mode, caught by a curved wall's
// circle below (Ctrl off); and a round void's point drag refused for the lot says so.
import { act } from 'react'
import { Mesh, SphereGeometry, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { HouseDoc, Vec2, Void } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { BEND_RADIUS } from '../floors/EdgeBendHandle'
import { FLOOR_CROSSES } from '../floors/floorOutline'
import { slabHoles } from '../floors/slab'
import { VOID_BEND_LABEL } from '../floors/useEdgeBend'
import { arcOf } from '../walls/arc'
import { isMesh, mountScene, type Rig, type World } from '../walls/testRig'
import { addWall, at, house, rect } from './testDocs'
import { VoidsLayer } from './VoidsLayer'

vi.mock('../floors/textures', () => ({ floorTexture: () => new Texture(), floorThumbnail: () => '' }))

const R = 2.5
const turn = (degrees: number, r = R): Vec2 => at(r * Math.cos((degrees * Math.PI) / 180), r * Math.sin((degrees * Math.PI) / 180))

const voidOf = (nodes: Vec2[], bulges?: number[]): Void => ({
  id: 'v',
  levelId: 'l1',
  nodes,
  ...(bulges ? { bulges } : {}),
  railing: true,
  railingFinish: DEFAULT_FINISH.steel(),
})

/** Two levels; below level 1 a ring of two half-circle walls of radius R about the origin. */
function ring(shape: Void): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'l1', height: 3 },
  ]
  addWall(doc, 'n', 'ground', at(-R, 0), at(R, 0)).walls.n.bulge = R
  addWall(doc, 's', 'ground', at(R, 0), at(-R, 0)).walls.s.bulge = R
  doc.voids.v = shape
  return doc
}
const withVoid = (shape: Void) => {
  const doc = house()
  doc.voids.v = shape
  return doc
}

let rig: Rig
let base = 0
async function open(doc: HouseDoc, editing = true) {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing, activeLevelId: 'l1', toasts: [] })
  useUI.getState().setSelection({ kind: 'void', id: 'v' })
  base = levelBase(doc, 'l1')
  rig = await mountScene(<VoidsLayer />)
}
const on = (p: Vec2): World => [p.x, base, p.z]

// The bend spheres, not their rims.
const spheres = () =>
  rig.find(isMesh).filter((m) => m.geometry.type === 'SphereGeometry' && (m.geometry as SphereGeometry).parameters.radius === BEND_RADIUS && m.parent?.type === 'Group')
const where = (m: Mesh) => m.getWorldPosition(m.position.clone()).toArray()
const stored = () => useHouse.getState().doc.voids.v
const history = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const release = () => act(async () => void window.dispatchEvent(new Event('pointerup')))
/**
 * Drags edge `index`'s sphere to `to`, Ctrl held or not, and lets go. It goes 3 m out first: on the rig's 100 px
 * screen a shorter move is within the click slop, and a drag that never left it is a click.
 */
async function bend(index: number, to: Vec2, ctrlKey = false) {
  await rig.send('Down', where(spheres()[index]), 1)
  await rig.send('Move', on(at(to.x + 3, to.z)), 1, ctrlKey)
  await rig.send('Move', on(to), 1, ctrlKey)
  await release()
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({ tool: 'select', editing: false, floorMode: 'floor', selection: null, hoveredNode: null, toasts: [], activeLevelId: 'ground', objectSnap: true })
})
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('bending a void edge', () => {
  it('shows a sphere at each edge’s middle in edit mode; none out of it, none on a round void', async () => {
    await open(withVoid(voidOf(rect(-1, -1, 1, 1), [0.5, 0, 0, 0])))
    const middles = spheres().map(where)
    expect(middles).toHaveLength(4)
    // Edge 0 bowed 0.5 m out past z = -1.
    expect(middles[0][0]).toBeCloseTo(0, 6)
    expect(middles[0][2]).toBeCloseTo(-1.5, 6)
    await rig.unmount()
    await open(withVoid(voidOf(rect(-1, -1, 1, 1))), false)
    expect(spheres()).toHaveLength(0)
    await rig.unmount()
    await open(withVoid(voidOf([at(-1, 0), at(1, 0)], [1, 1])))
    expect(spheres()).toHaveLength(0)
  })

  describe('without object snapping', () => {
    beforeEach(() => useUI.setState({ objectSnap: false }))

    it('bends the edge with a drag, as one undo step named "Bend void edge"', async () => {
      await open(withVoid(voidOf(rect(-1, -1, 1, 1))))
      await bend(0, at(0, -1.75))
      expect(stored().bulges).toEqual([0.75, 0, 0, 0])
      expect(history()).toEqual([VOID_BEND_LABEL])
      useHouse.getState().undo()
      expect(stored()).not.toHaveProperty('bulges')
    })

    it('straightens the edge on a double-click', async () => {
      await open(withVoid(voidOf(rect(-1, -1, 1, 1), [0.5, 0, 0.25, 0])))
      const [edge0] = spheres()
      // v57: both its presses on the handle.
      for (let press = 0; press < 2; press++) {
        await rig.send('Down', where(edge0), 1)
        await rig.send('Up', where(edge0))
        await release()
      }
      await rig.send('DoubleClick', where(edge0))
      expect(stored().bulges).toEqual([0, 0, 0.25, 0])
      expect(history()).toEqual([VOID_BEND_LABEL])
    })

    it('refuses a bend that crosses the outline: toasted on release, nothing committed', async () => {
      await open(withVoid(voidOf(rect(-1, -0.2, 1, 0.2))))
      // Edge 0 bowed a whole metre in, through edge 2 at z = 0.2.
      await bend(0, at(0, 0.9))
      expect(stored()).not.toHaveProperty('bulges')
      expect(history()).toEqual([])
      expect(toasts()).toEqual([FLOOR_CROSSES])
    })
  })

  describe('over a round room below', () => {
    // A triangle whose edge 0 runs between two points on the ring, -40° to -120°, straight.
    const triangle = () => voidOf([turn(-40), turn(-120), at(0, 0)])
    const radius = () => arcOf({ a: stored().nodes[0], b: stored().nodes[1], bulge: stored().bulges![0] })!

    it('takes the walls’ circle, and the slab hole then reaches their far face', async () => {
      await open(ring(triangle()))
      await bend(0, turn(-80, R - 0.1))
      const arc = radius()
      expect(arc.radius).toBeCloseTo(R, 6)
      expect(arc.center.x).toBeCloseTo(0, 6)
      expect(arc.center.z).toBeCloseTo(0, 6)
      expect(history()).toEqual([VOID_BEND_LABEL])
      const far = R + WALL_THICKNESS / 2
      const onArc = slabHoles(useHouse.getState().doc, 'l1')[0].filter((p) => Math.hypot(p.x, p.z) > 1.5)
      expect(onArc.length).toBeGreaterThan(20)
      for (const p of onArc) expect(Math.hypot(p.x, p.z)).toBeCloseTo(far, 2)
    })

    it('with Ctrl held the bend is the pointer’s own, off the circle', async () => {
      await open(ring(triangle()))
      await bend(0, turn(-80, R - 0.1), true)
      // The step-rounded bend: 0.5 m out, a negative bulge from -40° to -120°.
      expect(stored().bulges![0]).toBe(-0.5)
      expect(Math.abs(radius().radius - R)).toBeGreaterThan(0.05)
    })
  })
})

describe('a round void’s point drag', () => {
  beforeEach(() => useUI.setState({ objectSnap: false }))

  it('is refused with the lot’s reason when the circle would leave the lot', async () => {
    // Near the lot's north edge at z = 12: the circle reaches z = 11.8.
    await open(withVoid(voidOf([at(-0.4, 11.4), at(0.4, 11.4)], [0.4, 0.4])))
    const handles = rig.find(isMesh).filter((m) => m.geometry.type === 'CircleGeometry' && m.parent?.type === 'Group')
    const east = handles.find((m) => where(m)[0] > 0)!
    await rig.send('Down', where(east), 1)
    // Both points stay on the lot, but the circle, now 1 m round, would reach z = 12.4.
    await rig.send('Move', on(at(4, 11.4)), 1)
    await rig.send('Move', on(at(1.6, 11.4)), 1)
    await release()
    expect(stored().nodes).toEqual([at(-0.4, 11.4), at(0.4, 11.4)])
    expect(toasts()).toEqual([OFF_LOT])
  })
})
