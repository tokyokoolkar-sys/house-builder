// v56 (SPEC v56 rule 6): where a floor lies on both sides of an opening that goes on through its storey's floor, they meet under
// it: no slit beside the glass shows the storey below. Where one side has none, every floor still stops at the wall's face.
import { act } from 'react'
import { Mesh, Raycaster, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, Id, Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { wallSides } from '../../core/wallFaces'
import { standingOf } from '../openings/runs'
import { arcLength, leftNormalAt, pointAt } from '../walls/arc'
import { insideOpening } from '../walls/insideOpening'
import { addOpening, docWith, type Ends } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { WallMeshes } from '../walls/WallMeshes'
import { alongEdge } from '../railings/railingFollow'
import { newRoof } from '../roofs/room'
import { heldAt } from './besideWindows'
import { FloorsLayer } from './FloorsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | undefined
beforeEach(() => void vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  vi.unstubAllGlobals()
})

const BASE = WALL_HEIGHT + SLAB_THICKNESS
const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]
const ROOM: Record<string, Ends> = { s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] }

/** A 6 x 4 m room on the ground and one over it, and in their south wall a window from x = 2 to 4 up through the floor: in the walls of both storeys, or in one tall wall. */
function house(tall: boolean, change: (doc: HouseDoc) => void = () => {}): HouseDoc {
  const upper = Object.entries(ROOM).filter(([id]) => !(tall && id === 's'))
  const doc = docWith({ ...ROOM, ...Object.fromEntries(upper.map(([id, ends]) => [`u${id}`, ends])) })
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  for (const [id] of upper) doc.walls[`u${id}`].levelId = 'l1'
  if (tall) doc.walls.s.heightTo = 'l1'
  addOpening(doc, 'o', 's', 3, 'windowSmall')
  Object.assign(doc.openings.o, { width: 2, sill: 1, height: WALL_HEIGHT + SLAB_THICKNESS + 0.3 })
  change(doc)
  return doc
}

const floor = (id: Id, nodes: Vec2[], more: Partial<FloorShape> = {}): FloorShape => ({ id, levelId: 'l1', nodes, height: 0, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall(), ...more })
/** A terrace before the whole south wall, from the walls' line on. */
const terrace = (doc: HouseDoc, more: Partial<FloorShape> = {}) => void (doc.floors.t = floor('t', rect(0, -3, 6, 0), more))

async function show(doc: HouseDoc): Promise<void> {
  await rig?.unmount()
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: null, selected: [], cutaway: 'up', activeLevelId: 'l1', toasts: [] })
  rig = await mountScene(
    <>
      <WallMeshes />
      <FloorsLayer />
    </>,
  )
  await settle()
}
/** How far across the wall is looked down on, from its left face (0) to its right one (1). */
const ACROSS = [0.005, 0.05, 0.15, 0.25, 0.35, 0.45, 0.499, 0.501, 0.55, 0.65, 0.75, 0.85, 0.95, 0.995]
/** No floor anywhere inside the wall, but for the 2 mm a floor's edge stands past its face. */
const OPEN = expect.arrayContaining(ACROSS.slice(1, -1))
const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))

/**
 * Looking straight down on the floor inside the window: how far across the wall from its left face (0) to its right one (1) no
 * floor lies there, at each of these shares of the way along it. Meshes are asked as they are drawn, whatever the tool may pick.
 */
function slits(along = [0.02, 0.25, 0.5, 0.75, 0.98]): Record<string, number[]> {
  const doc = useHouse.getState().doc
  const meshes = rig!.find(isMesh)
  meshes.forEach((mesh) => mesh.updateWorldMatrix(true, false))
  const { wall, from, to } = standingOf(doc, doc.openings.o).carriers.find((c) => c.storey === 0)!
  const sides = wallSides(wall)
  const found: Record<string, number[]> = {}
  for (const share of along) {
    const s = from + (to - from) * share
    const [p, n] = [pointAt(wall, s), leftNormalAt(wall, s)]
    const open = ACROSS.filter((across) => {
      const off = sides.left - across * (sides.left + sides.right)
      const ray = new Raycaster(new Vector3(p.x + n.x * off, BASE + 0.2, p.z + n.z * off), new Vector3(0, -1, 0), 0, 0.22)
      return !meshes.some((mesh) => {
        const hits: never[] = []
        Mesh.prototype.raycast.call(mesh, ray, hits)
        return hits.length > 0
      })
    })
    if (open.length) found[share] = open
  }
  return found
}
const inside = () => insideOpening(useHouse.getState().doc, 'o', rig!.find(isMesh))

const WALLS = [['a wall on each storey', false], ['one tall wall', true]] as const

/** What the floors of a storey stop at inside the window, metres of its length. */
const stopsAlong = (doc: HouseDoc, levelId: Id) => heldAt(doc, levelId).windows.reduce((sum, { body }) => sum + body.reduce((all, [a, b]) => all + Math.hypot(b.x - a.x, b.z - a.z), 0), 0)

describe.each(WALLS)('SPEC v56 rule 6, a window through the floor in %s', (_, tall) => {
  it.each<[string, (doc: HouseDoc) => void]>([
    ['a room and a terrace drawn on the walls\' line', terrace],
    ['a terrace drawn from the wall\'s outer face', (doc) => terrace(doc, { nodes: rect(0, -3, 6, -0.075) })],
    ['a terrace of glass', (doc) => terrace(doc, { finish: { kind: 'glass', color: '#ffffff' } as FloorShape['finish'] })],
    ['a terrace in two halves', (doc) => void Object.assign(doc.floors, { a: floor('a', rect(0, -3, 3, 0)), b: floor('b', rect(3, -3, 6, 0)) })],
    ['one floor drawn across the wall', (doc) => terrace(doc, { nodes: rect(0, -3, 6, 4) })],
    ['a floor of its own laid in the room', (doc) => { terrace(doc); doc.floors.in = floor('in', rect(0, 0, 6, 4)) }],
    ['two drawn floors and no room', (doc) => { terrace(doc); for (const id of ['ue', 'un', 'uw']) delete doc.walls[id]; doc.floors.in = floor('in', rect(0, 0, 6, 4)) }],
    ['a thick wall off its line', (doc) => { terrace(doc, { nodes: rect(0, -3, 6, -0.05) }); for (const id of ['s', 'us']) if (doc.walls[id]) Object.assign(doc.walls[id], { thickness: 0.4, offset: 0.1 }) }],
    ['a flat roof of the storey below as high as the floor', (doc) => void (doc.roofs.r = newRoof('r', { nodes: rect(0, -3, 6, 0), bulges: [0, 0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0, baseOffset: 0, slabThickness: SLAB_THICKNESS }))],
    ['a room on each side', (doc) => {
      for (const [id, ends] of Object.entries({ we: [6, 0, 6, -3], ws: [6, -3, 0, -3], ww: [0, -3, 0, 0] } satisfies Record<string, Ends>)) {
        Object.assign(doc.walls, docWith({ [id]: ends, [`u${id}`]: ends }).walls)
        doc.walls[`u${id}`].levelId = 'l1'
      }
    }],
    ['a curved wall', (doc) => {
      for (const id of ['s', 'us']) if (doc.walls[id]) doc.walls[id].bulge = 0.6
      doc.openings.o.offset = arcLength(doc.walls.s) / 2
      terrace(doc, { nodes: rect(-1, -4, 7, 1.2) })
      // Its own edge along the wall, as the room's.
      doc.floors.t.nodes = [{ x: 0, z: 0 }, { x: 0, z: -4 }, { x: 6, z: -4 }, { x: 6, z: 0 }]
      doc.floors.t.bulges = [0, 0, 0, -0.6]
    }],
  ])('%s: no slit, looking down beside the glass', async (_name, change) => {
    await show(house(tall, change))
    expect(slits()).toEqual({})
  })

  // Known (END-LIST): with one tall wall, a drawn floor whose side goes on in line with a wall upstairs has its edge along the tall wall
  // at that wall's face, and with no room there no other floor runs on under the glass.
  const known = tall ? it.fails : it
  known('two drawn floors and no room, a wall upstairs in line with the terrace\'s side: no slit, looking down beside the glass', async () => {
    await show(house(tall, (doc) => { terrace(doc); delete doc.walls.ue; doc.floors.in = floor('in', rect(0, 0, 6, 4)) }))
    expect(slits()).toEqual({})
  })

  it('a terrace along half of the window: they meet there, and beyond its end the room\'s floor stops at the wall', async () => {
    await show(house(tall, (doc) => terrace(doc, { nodes: rect(0, -3, 3, 0) })))
    const found = slits([0.02, 0.25, 0.49, 0.6, 0.98])
    expect(found).toEqual({ 0.6: OPEN, 0.98: OPEN })
  })

  it.each<[string, (doc: HouseDoc) => void]>([
    ['nothing outside', () => {}],
    ['a hidden terrace', (doc) => terrace(doc, { hidden: true })],
    ['a platform from the wall\'s outer face, which has nothing under it', (doc) => terrace(doc, { height: 0.05, nodes: rect(0, -3, 6, -0.075) })],
    ['a terrace half a metre off', (doc) => terrace(doc, { nodes: rect(0, -3, 6, -0.5) })],
    ['an opening in the room\'s floor along the window', (doc) => { terrace(doc); doc.voids.v = { id: 'v', levelId: 'l1', nodes: rect(1, 0, 5, 2) } as HouseDoc['voids'][Id] }],
  ])('%s: nothing of a floor stands in front of the glass', async (_name, change) => {
    await show(house(tall, change))
    expect(inside()).toEqual({})
    expect(slits([0.5])).toEqual({ 0.5: OPEN })
  })

  it('follows a floor that comes and goes, and a stair whose hole takes the room\'s away', async () => {
    await show(house(tall))
    const stair: Stair = { id: 'up', levelId: 'ground', at: { x: 0.4, z: 0.575 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
    const change = async (mutate: (doc: HouseDoc) => void) => {
      await act(async () => useHouse.getState().commit('test', mutate))
      await settle()
    }
    expect(slits([0.5])).toEqual({ 0.5: OPEN })
    await change((doc) => terrace(doc))
    expect(slits()).toEqual({})
    await change((doc) => void (doc.stairs.up = stair))
    expect(slits([0.5])).toEqual({ 0.5: OPEN })
    expect(inside()).toEqual({})
    await change((doc) => void delete doc.stairs.up)
    expect(slits()).toEqual({})
    await change((doc) => void delete doc.floors.t)
    expect(inside()).toEqual({})
  })

  it('a copy of a railing goes along with the rounded floor it is linked to', () => {
    // The railing asks for the floor's outline while the change is still being made, and that asks for the house with its copies.
    useHouse.getState().load(house(tall, (doc) => {
      terrace(doc, { smoothBlend: true, roundness: 0.5 })
      const along = { kind: 'floor', id: 't', edge: 0 } as const
      doc.railings.r = { id: 'r', levelId: 'l1', nodes: alongEdge(structuredClone(doc), along)!.nodes, kind: 'bars', height: 1, finish: { kind: 'painted', color: '#ffffff' }, along }
      doc.repeats.row = { id: 'row', members: [{ kind: 'floor', id: 't' }, { kind: 'railing', id: 'r' }], along: { x: 0, y: 0, z: -12 }, count: 2 }
    }))
    useHouse.getState().commit('test', (doc) => void doc.floors.t.nodes.forEach((p) => p.z === -3 && (p.z = -4)))
    const { doc } = useHouse.getState()
    expect(doc.railings.r.along).toBeDefined()
    expect(Object.keys(houseView(doc).railings)).toHaveLength(2)
    expect(houseView(doc)).toEqual(houseView(structuredClone(doc)))
  })

  it('asks each storey for itself: a window up through two floors, with a terrace at the upper one alone', () => {
    const doc = house(tall, (d) => {
      d.levels.push({ id: 'l2', height: WALL_HEIGHT })
      for (const id of Object.keys(ROOM)) if (!(tall && id === 's')) d.walls[`t${id}`] = { ...structuredClone(d.walls[id]), id: `t${id}`, levelId: 'l2', heightTo: undefined }
      if (tall) d.walls.s.heightTo = 'l2'
      d.openings.o.height = 2 * (WALL_HEIGHT + SLAB_THICKNESS) + 0.3
      terrace(d, { levelId: 'l2' })
    })
    expect([stopsAlong(doc, 'l1'), stopsAlong(doc, 'l2')].map((metres) => Math.round(metres * 1000) / 1000)).toEqual([2, 0])
  })
})
