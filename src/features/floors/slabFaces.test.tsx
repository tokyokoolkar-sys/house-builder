// v56 (SPEC v56 rules 2 and 3): what the upright faces of an upper floor's slab wear: the slab's own paint, its storey's, the
// paint of the wall standing on the edge, or what it wore before; and the rim of a hole in it the hole's own.
import { act } from 'react'
import { Raycaster, Vector3, type Material, type Mesh, type MeshStandardMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS } from '../../core/constants'
import { loadManifold } from '../../core/csg'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, RoomFinish, Vec2, Wall, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { addOpening, at, wall } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { WallMeshes } from '../walls/WallMeshes'
import { emptyDoc } from '../../core/doc'
import { FloorsLayer } from './FloorsLayer'
import { slabEdgeFor } from './materials'
import { LEDGE } from './slabFaces'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const paint = (color: `#${string}`, kind: WallFinish['kind'] = 'plaster'): WallFinish => ({ kind, color })
const CHALK = DEFAULT_FINISH.wall()
const [NORTH, EAST, SOUTH, WEST, INSIDE, BELOW, OWN, STOREY, RIM, RIM2] = ['#110000', '#220000', '#330000', '#440000', '#550000', '#660000', '#770000', '#880000', '#990000', '#aa0000'].map((color) => paint(color as `#${string}`))
const SIDES = [NORTH, EAST, SOUTH, WEST]

/** A closed run of walls: side A looks out, in its own colour, side B in. */
function ring(doc: HouseDoc, levelId: string, corners: Vec2[], outside: WallFinish[], change: Partial<Wall> = {}): void {
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]
    const id = `${levelId}-${i}`
    doc.walls[id] = { ...wall(id, [a.x, a.z, b.x, b.z]), levelId, finish: { left: outside[i % outside.length], right: INSIDE }, ...change }
  })
}
const BOX = [at(-4, -3), at(4, -3), at(4, 3), at(-4, 3)]
const pinned = (levelId: string, spot: Vec2, change: Partial<RoomFinish>): RoomFinish => ({ id: `${levelId}-room`, levelId, at: spot, floor: DEFAULT_FINISH.floor(), ceiling: CHALK, ...change })

function twoStoreys(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 2.8 })
  ring(doc, 'ground', BOX, [CHALK])
  ring(doc, 'l1', BOX, SIDES)
  doc.rooms.g = { ...pinned('ground', at(0, 0), { ceiling: BELOW }), id: 'g' }
  return doc
}
const terrace = (nodes: Vec2[], change: Partial<HouseDoc['floors'][string]> = {}): HouseDoc['floors'][string] => ({ id: 'f', levelId: 'l1', nodes, finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: CHALK, ...change })
const opening = (id: string, nodes: Vec2[], rim?: WallFinish): HouseDoc['voids'][string] => ({ id, levelId: 'l1', nodes, railing: false, railingFinish: DEFAULT_FINISH.steel(), ...(rim ? { rim } : {}) })
const square = (x: number, z: number, half = 0.5) => [at(x - half, z - half), at(x + half, z - half), at(x + half, z + half), at(x - half, z + half)]
const cut = (id: string, spot: Vec2, lift: number, height: number, rims?: Record<string, WallFinish>): FreeShape => ({
  id, levelId: 'ground', kind: 'box', mode: 'cut', at: spot, lift, size: { x: 1, y: height, z: 1 }, rotation: { yaw: 0, pitch: 0, roll: 0 }, finish: CHALK, ...(rims ? { rims } : {}),
})

let rig: Rig
beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  useUI.setState({ tool: 'select' })
  vi.unstubAllGlobals()
})
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))

async function open(doc: HouseDoc, activeLevelId = doc.levels.at(-1)!.id) {
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'paint', activeLevelId, cutaway: 'up' })
  rig = await mountScene(<><WallMeshes /><FloorsLayer /></>)
  await settle()
}

const isSlab = (mesh: Mesh) => {
  const tag = pickOf(mesh)
  return Array.isArray(mesh.material) && !!tag && ('room' in tag || tag.selection.kind === 'floor')
}
interface Seen {
  color: string
  uv: Vector3
}
/** What a slab wears where a ray from `from` looking `way` first meets one, by its colour; null when it meets none. */
function seen(from: Vector3, way: Vector3, among: (mesh: Mesh) => boolean = isSlab): Seen | null {
  const [hit] = new Raycaster(from, way.normalize()).intersectObjects(rig.find(isMesh).filter(among), false)
  if (!hit) return null
  const { material } = hit.object as Mesh
  const drawn = (Array.isArray(material) ? material[hit.face!.materialIndex] : (material as Material)) as MeshStandardMaterial
  return { color: `#${drawn.color.getHexString()}`, uv: new Vector3(hit.uv!.x, hit.uv!.y, 0) }
}
/** The edge of level l1's slab met at (x, z) from `out` metres off, looking square at it; half a slab under the floor. */
const edgeAt = (x: number, z: number, out: Vec2, levelId = 'l1', height = -SLAB_THICKNESS / 2) =>
  seen(new Vector3(x + out.x, levelBase(useHouse.getState().doc, levelId) + height, z + out.z), new Vector3(-out.x, 0, -out.z))?.color
const underAt = (x: number, z: number) => seen(new Vector3(x, 1, z), new Vector3(0, 1, 0))?.color
const [N, E, S, W] = [at(0, -1), at(1, 0), at(0, 1), at(-1, 0)]
/** the outside of a wall of the box in its own colour, wherever along it */
const HALF = 0.075

describe('the edge of a slab (rule 2)', () => {
  it('wears the paint of the wall that stands on it, each wall its own, right up to the corner', async () => {
    await open(twoStoreys())
    for (const x of [-4 - HALF + 0.01, -2, 0, 3, 4 + HALF - 0.01]) expect([edgeAt(x, -3, N), edgeAt(x, 3, S)]).toEqual([NORTH.color, SOUTH.color])
    for (const z of [-3 - HALF + 0.01, 0, 3 + HALF - 0.01]) expect([edgeAt(4, z, E), edgeAt(-4, z, W)]).toEqual([EAST.color, WEST.color])
  })

  it('its underside never does: the ceiling below, as before', async () => {
    await open(twoStoreys())
    expect(underAt(0, 0)).toBe(BELOW.color)
    expect(underAt(-4, 0)).toBe(BELOW.color)
  })

  it("wears the room's own paint before the storey's, and the storey's before the wall's, underside and all", async () => {
    const doc = twoStoreys()
    doc.levels[1].slabEdge = STOREY
    await open(doc)
    expect([edgeAt(0, -3, N), edgeAt(4, 0, E), underAt(0, 0)]).toEqual([STOREY.color, STOREY.color, STOREY.color])
    await act(async () => useHouse.getState().commit('one', (draft) => void (draft.rooms.r = pinned('l1', at(0, 0), { edge: OWN }))))
    expect([edgeAt(0, -3, N), edgeAt(4, 0, E), underAt(0, 0)]).toEqual([OWN.color, OWN.color, OWN.color])
    await act(async () => useHouse.getState().commit('two', (draft) => void delete draft.levels[1].slabEdge))
    expect([edgeAt(0, -3, N), underAt(0, 0)]).toEqual([OWN.color, OWN.color])
    await act(async () => useHouse.getState().commit('three', (draft) => void delete draft.rooms.r))
    expect([edgeAt(0, -3, N), underAt(0, 0)]).toEqual([NORTH.color, BELOW.color])
  })

  it("wears the lower band's paint where the wall has one, and under a door the same", async () => {
    const doc = twoStoreys()
    const north = doc.walls['l1-0']
    north.band = { left: { height: 1, finish: RIM } }
    addOpening(doc, 'door', 'l1-2', 4, 'door')
    await open(doc)
    expect([edgeAt(0, -3, N), edgeAt(0, 3, S), edgeAt(2, 3, S)]).toEqual([RIM.color, SOUTH.color, SOUTH.color])
  })

  it('a pattern runs on from the wall into it without a jump', async () => {
    const doc = twoStoreys()
    for (const id of ['l1-0', 'l1-1']) doc.walls[id].finish.left = { ...doc.walls[id].finish.left, kind: 'brick' }
    await open(doc)
    const base = levelBase(doc, 'l1')
    for (const [x, z, out] of [[-3.3, -3, N], [2.2, -3, N], [4, 1.4, E]] as const) {
      const from = (height: number) => new Vector3(x + out.x, base + height, z + out.z)
      const way = new Vector3(-out.x, 0, -out.z)
      const edge = seen(from(-0.05), way.clone())!
      const face = seen(from(0.05), way.clone(), (mesh) => !isSlab(mesh))!
      expect(edge.uv.x).toBeCloseTo(face.uv.x, 4)
      expect(face.uv.y - edge.uv.y).toBeCloseTo(0.1, 4)
    }
  })

  it('under a curved wall it wears that wall all along', async () => {
    const doc = twoStoreys()
    for (const id of ['ground-1', 'l1-1']) doc.walls[id].bulge = -0.3
    await open(doc)
    for (const z of [-2.9, -2, -0.7, 0, 1.1, 2.9]) expect(edgeAt(4, z, at(4, 0))).toBe(EAST.color)
  })

  it('a hidden wall gives it nothing, nor does one standing on a platform', async () => {
    const doc = twoStoreys()
    doc.walls['l1-0'].hidden = true
    doc.walls['l1-1'].base = 0.4
    await open(doc)
    expect([edgeAt(0, -3, N), edgeAt(4, 0, E), edgeAt(0, 3, S)]).toEqual([BELOW.color, BELOW.color, SOUTH.color])
  })

  describe('a drawn floor', () => {
    const wide = [at(-5, -4), at(5, -4), at(5, 4), at(-5, 4)]
    /** Upstairs a drawn floor alone, with these walls on it. */
    function deck(walls: Wall[], change: Partial<HouseDoc['floors'][string]> = {}, nodes = wide): HouseDoc {
      const doc = emptyDoc()
      doc.levels.push({ id: 'l1', height: 2.8 })
      doc.floors.f = terrace(nodes, change)
      for (const one of walls) doc.walls[one.id] = { ...one, levelId: 'l1', finish: { left: NORTH, right: EAST } }
      return doc
    }

    it('under no wall keeps its own, else white', async () => {
      await open(deck([]))
      expect([edgeAt(0, -4, N), underAt(0, 0)]).toEqual([`#${slabEdgeFor(CHALK).color.getHexString()}`, edgeAt(5, 0, E)])
      await act(async () => useHouse.getState().commit('one', (draft) => void (draft.floors.f.edge = OWN)))
      expect([edgeAt(0, -4, N), underAt(0, 0)]).toEqual([OWN.color, OWN.color])
    })

    it("wears a wall's paint only as long as the wall is", async () => {
      // Side A of a wall going to +x looks north.
      await open(deck([wall('w', [-2, -4 + HALF, 1, -4 + HALF])]))
      const bare = edgeAt(4, -4, N)
      expect([edgeAt(-1.9, -4, N), edgeAt(0.9, -4, N)]).toEqual([NORTH.color, NORTH.color])
      expect([edgeAt(-2.2, -4, N), edgeAt(1.2, -4, N), edgeAt(0, 4, S)]).toEqual([bare, bare, bare])
      expect(bare).not.toBe(NORTH.color)
    })

    it('a wall that meets it with its end, or at a slant, paints none of it', async () => {
      await open(deck([wall('square', [0, 0, 0, -4 + HALF]), wall('slant', [2, -3.95, 4, -3.4])]))
      const bare = edgeAt(-4, -4, N)
      for (const x of [-0.05, 0, 0.05, 1.9, 2.1, 2.4, 3]) expect(edgeAt(x, -4, N)).toBe(bare)
      expect([NORTH.color, EAST.color]).not.toContain(bare)
    })

    it('standing out from its wall as a ledge, it wears the wall up to LEDGE, and past it does not', async () => {
      const off = (ledge: number) => wall('w', [-4, -4 + HALF + ledge, 4, -4 + HALF + ledge])
      await open(deck([off(LEDGE - 0.02)]))
      expect(edgeAt(0, -4, N)).toBe(NORTH.color)
      await act(async () => useHouse.getState().commit('in', (draft) => void Object.assign(draft.walls.w, { a: at(-4, -4 + HALF + LEDGE + 0.02), b: at(4, -4 + HALF + LEDGE + 0.02) })))
      expect(edgeAt(0, -4, N)).not.toBe(NORTH.color)
    })
  })

  it("over thicker walls below, the two walls' paints meet at the ledge's own corner, and the pattern still runs on", async () => {
    const doc = twoStoreys()
    for (const id of ['ground-0', 'ground-1', 'ground-2', 'ground-3']) doc.walls[id].thickness = 0.4
    for (const id of ['l1-0', 'l1-1']) doc.walls[id].finish.left = { ...doc.walls[id].finish.left, kind: 'brick' }
    // No room upstairs: a drawn floor alone, reaching out over the walls below.
    delete doc.walls['l1-3']
    doc.floors.f = terrace(BOX)
    await open(doc)
    const [x, z] = [4 + 0.2, -3 - 0.2]
    expect([edgeAt(x - 0.01, z, N), edgeAt(x, z + 0.01, E)]).toEqual([NORTH.color, EAST.color])
    expect([edgeAt(0, z, N), edgeAt(x, 0, E)]).toEqual([NORTH.color, EAST.color])
    const base = levelBase(doc, 'l1')
    const edge = seen(new Vector3(1.3, base - 0.05, -5), new Vector3(0, 0, 1))!
    const face = seen(new Vector3(1.3, base + 0.05, -5), new Vector3(0, 0, 1), (mesh) => !isSlab(mesh))!
    expect(edge.uv.x).toBeCloseTo(face.uv.x, 4)
  })

  it('under a wall thicker than the slab reaches nothing pale shows from outside, nor under the wall beside it', async () => {
    const doc = twoStoreys()
    doc.walls['l1-0'].thickness = 0.5
    await open(doc)
    const base = levelBase(doc, 'l1')
    const outside = (x: number, z: number, out: Vec2, height: number) => seen(new Vector3(x + out.x, base + height, z + out.z), new Vector3(-out.x, 0, -out.z), (mesh) => !!pickOf(mesh))?.color
    for (const height of [-0.19, -0.1, -0.01, 0.02]) expect([outside(0, -3.25, N, height), outside(4, 0, E, height)]).toEqual([NORTH.color, EAST.color])
  })

  it('two walls in one line, one thicker: the slab steps between them, and the step wears the one standing farther out', async () => {
    const doc = twoStoreys()
    for (const levelId of ['ground', 'l1']) {
      const north = doc.walls[`${levelId}-0`]
      doc.walls[`${levelId}-thick`] = { ...north, id: `${levelId}-thick`, a: at(1, -3), thickness: 0.35, finish: { left: levelId === 'l1' ? RIM : CHALK, right: INSIDE } }
      doc.walls[`${levelId}-0`] = { ...north, b: at(1, -3) }
    }
    await open(doc)
    expect([edgeAt(0.9, -3, N), edgeAt(1.1, -3, N), edgeAt(3, -3, N), edgeAt(4, -2, E)]).toEqual([NORTH.color, RIM.color, RIM.color, EAST.color])
    // The step looks west, between the two faces.
    expect(edgeAt(1, -3 - 0.12, at(-0.5, 0))).toBe(RIM.color)
  })

  it("a glass floor's sides stay glass, whatever it, its storey or its walls are painted", async () => {
    const doc = twoStoreys()
    doc.rooms.r = pinned('l1', at(0, 0), { floor: { kind: 'glass', color: 'chalk' } as never, edge: OWN })
    doc.levels[1].slabEdge = STOREY
    await open(doc)
    expect(edgeAt(0, -3, N)).toBe('#cfe6e2')
  })

  it("a repeat's copies of a wall give a floor under them theirs", async () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'l1', height: 2.8 })
    doc.floors.f = terrace([at(-5, -4), at(5, -4), at(5, 4), at(-5, 4)])
    doc.walls.w = { ...wall('w', [-4, -4 + HALF, -3, -4 + HALF]), levelId: 'l1', finish: { left: NORTH, right: EAST } }
    doc.repeats.q = { id: 'q', members: [{ kind: 'wall', id: 'w' }], along: { x: 3, y: 0, z: 0 }, count: 3 }
    await open(doc)
    const bare = edgeAt(5, 0, E)
    expect([-3.5, -0.5, 2.5, -2, 1, 4].map((x) => edgeAt(x, -4, N))).toEqual([NORTH.color, NORTH.color, NORTH.color, bare, bare, bare])
  })
})

describe('the rim of a hole (rule 3)', () => {
  it("a drawn opening's own paint is on its rim alone; one without wears the edge of its slab, never a wall's", async () => {
    const doc = twoStoreys()
    doc.voids = { a: opening('a', square(-2, 0), RIM), b: opening('b', square(2, 0)) }
    await open(doc)
    for (const out of [N, E, S, W]) {
      expect(edgeAt(-2 - out.x * 0.5, -out.z * 0.5, at(out.x * 0.3, out.z * 0.3))).toBe(RIM.color)
      expect(edgeAt(2 - out.x * 0.5, -out.z * 0.5, at(out.x * 0.3, out.z * 0.3))).toBe(BELOW.color)
    }
    expect([edgeAt(0, -3, N), underAt(0, 0)]).toEqual([NORTH.color, BELOW.color])
    await act(async () => useHouse.getState().commit('own', (draft) => void (draft.rooms.r = pinned('l1', at(0, 0), { edge: OWN }))))
    expect([edgeAt(2, -0.5, at(0, 0.3)), edgeAt(-2, -0.5, at(0, 0.3))]).toEqual([OWN.color, RIM.color])
  })

  it("right beside a wall it is a rim all the same: a wall's side toward the hole paints none of it", async () => {
    const doc = twoStoreys()
    // Its north side runs along the inner face of the north wall.
    doc.voids = { a: opening('a', [at(-2, -3 + HALF), at(-1, -3 + HALF), at(-1, -2), at(-2, -2)]), b: opening('b', [at(1, -3 + HALF), at(2, -3 + HALF), at(2, -2), at(1, -2)], RIM) }
    doc.walls['l1-0'].finish.right = EAST
    await open(doc)
    const sides = (x: number) => [edgeAt(x, -2, at(0, -0.3)), edgeAt(x - 0.5, -2.4, at(0.3, 0)), edgeAt(x + 0.5, -2.4, at(-0.3, 0))]
    expect([sides(-1.5), sides(1.5)]).toEqual([Array(3).fill(BELOW.color), Array(3).fill(RIM.color)])
    expect([edgeAt(-1.5, -3, N), edgeAt(1.5, -3, N)]).toEqual([NORTH.color, NORTH.color])
  })

  it('a round one is painted all round', async () => {
    const doc = twoStoreys()
    doc.voids.a = { ...opening('a', [at(-1, 0), at(1, 0)], RIM), bulges: [1, 1] }
    await open(doc)
    for (let k = 0; k < 24; k++) {
      const turn = (k * Math.PI) / 12 + 0.05
      expect(seen(new Vector3(0, levelBase(doc, 'l1') - 0.1, 0), new Vector3(Math.cos(turn), 0, Math.sin(turn)))?.color).toBe(RIM.color)
    }
  })

  it("a stair's opening has its own", async () => {
    const doc = twoStoreys()
    doc.stairs.s = { id: 's', levelId: 'ground', at: at(-2.5, 0), dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), rim: RIM }
    await open(doc)
    const inside = new Vector3(-1, levelBase(doc, 'l1') - 0.1, 0)
    for (const way of [N, S]) expect(seen(inside.clone(), new Vector3(way.x, 0, way.z))?.color).toBe(RIM.color)
    expect(edgeAt(0, -3, N)).toBe(NORTH.color)
  })

  it('one across two rooms is painted in both; two that run into one keep each its own part; one at the outside edge leaves that edge', async () => {
    const doc = twoStoreys()
    doc.walls.mid = { ...wall('mid', [0, -3, 0, 3]), levelId: 'l1' }
    doc.voids = { a: opening('a', square(0, 1.5), RIM), b: opening('b', square(-2, -1), RIM), c: opening('c', square(-1.5, -1), RIM2), d: opening('d', [at(2, -3), at(3, -3), at(3, -2), at(2, -2)], RIM) }
    await open(doc)
    expect([edgeAt(-0.5, 1.5, at(0.3, 0)), edgeAt(0.5, 1.5, at(-0.3, 0)), edgeAt(-0.3, 1, at(0, 0.3)), edgeAt(0.3, 2, at(0, -0.3))]).toEqual(Array(4).fill(RIM.color))
    expect([edgeAt(-2.5, -1, at(0.3, 0)), edgeAt(-1, -1, at(-0.3, 0)), edgeAt(-2.3, -1.5, at(0, 0.3)), edgeAt(-1.2, -1.5, at(0, 0.3))]).toEqual([RIM.color, RIM2.color, RIM.color, RIM2.color])
    expect([edgeAt(2.5, -2, at(0, -0.3)), edgeAt(1, -3, N), edgeAt(3.5, -3, N)]).toEqual([RIM.color, NORTH.color, NORTH.color])
  })

  it('the hole a cut makes has one in each slab it goes through, and leaves the hole beside it', async () => {
    await loadManifold()
    const doc = twoStoreys()
    doc.levels.push({ id: 'l2', height: 2.8 })
    ring(doc, 'l2', BOX, SIDES)
    doc.shapes = { c: cut('c', at(-2, 0), 1, 6, { '1': RIM, '2': RIM2 }), d: cut('d', at(2, 0), 1, 6) }
    await open(doc)
    await settle()
    const inside = (x: number, levelId: string) => seen(new Vector3(x, levelBase(doc, levelId) - 0.1, 0), new Vector3(0, 0, 1))?.color
    expect([inside(-2, 'l1'), inside(-2, 'l2')]).toEqual([RIM.color, RIM2.color])
    expect([inside(2, 'l1'), edgeAt(0, -3, N), edgeAt(0, -3, N, 'l2')]).toEqual([BELOW.color, NORTH.color, NORTH.color])
  })
})
