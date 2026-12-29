// v56: a slab asks only for the walls and the runs by its own sides (nearSides, runsNear), so a wall moved elsewhere in the storey
// leaves it as it is. What it is drawn as must be what all of the storey's gave it, number for number.
import { readFileSync } from 'node:fs'
import { act, createElement } from 'react'
import { BufferAttribute, BufferGeometry, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTO_FLOOR_Y, OPENING_PRESETS, SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { parseDoc } from '../../core/save'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { houseView } from '../../core/view'
import { groundSubscribers } from '../../scene/groundPointer'
import { levelRuns, runsNear } from '../finishes/levelRuns'
import type { RunLookup } from '../finishes/runs'
import { uprightFaceUVs } from '../finishes/uv'
import { wall } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { WallMeshes } from '../walls/WallMeshes'
import { floorWallBodies, nearSides, throughWallBodies, wallRests } from './besideWalls'
import { FloorsLayer } from './FloorsLayer'
import { roomsFor } from '../walls/useRooms'
import { levelSlabOutlines, roomSlabCuts } from './fit'
import { ownedStairHoles, ownedVoidHoles, slabTriangles } from './slab'
import { facedGeometry, facesIn, LEDGE, sideStretches, wallLines, type OwnedHole } from './slabFaces'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

/** Numbers from 0 to 1, the same ones each time (mulberry32). */
function dice(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Two storeys of rooms in a grid, `across` by `deep`, each room's walls its own pieces between the grid's corners. */
function grid(across: number, deep: number, corner: (i: number, j: number, level: number) => Vec2 = (i, j) => ({ x: i * 4, z: j * 3.5 })): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'up', height: 2.8 })
  for (const [k, { id: levelId }] of doc.levels.entries())
    for (let i = 0; i <= across; i++)
      for (let j = 0; j <= deep; j++)
        for (const [name, m, n] of [['x', i + 1, j], ['z', i, j + 1]] as const) {
          if (m > across || n > deep) continue
          const [a, b] = [corner(i, j, k), corner(m, n, k)]
          const id = `${levelId}-${name}${i}-${j}`
          doc.walls[id] = { ...wall(id, [a.x, a.z, b.x, b.z]), levelId }
        }
  return doc
}

/** One of those with its corners off the grid, and walls thick, thin, bent, low, set off their line, gone or with a hole down to the floor. */
function odd(seed: number): HouseDoc {
  const roll = dice(seed)
  const [across, deep] = [2 + Math.floor(roll() * 2), 1 + Math.floor(roll() * 3)]
  // Some houses stand square, their upper walls a little off the lower ones; some are all askew.
  const askew = roll() < 0.5 ? 0 : 0.5
  const corners = new Map<string, Vec2>()
  const doc = grid(across, deep, (i, j, level) => {
    const key = `${i},${j},${askew ? level : 0}`
    if (!corners.has(key)) corners.set(key, { x: i * 4 + askew * (roll() - 0.5), z: j * 3.5 + askew * (roll() - 0.5) })
    return corners.get(key)!
  })
  for (const one of Object.values(doc.walls)) {
    const what = roll()
    if (what < 0.06) delete doc.walls[one.id]
    else if (what < 0.2) one.thickness = 0.1 + roll() * 0.4
    else if (what < 0.26) one.bulge = (roll() - 0.5) * 1.2
    else if (what < 0.3) one.offset = (roll() - 0.5) * 0.2
    else if (what < 0.34) one.height = 0.03 + roll() * 3
    else if (what < 0.5) doc.openings[`o-${one.id}`] = { id: `o-${one.id}`, wallId: one.id, offset: 1.5, flip: false, frame: DEFAULT_FINISH.wall(), leaf: DEFAULT_FINISH.wall(), ...structuredClone(what < 0.42 ? OPENING_PRESETS.door : OPENING_PRESETS.windowSmall) } as HouseDoc['openings'][string]
  }
  const [x, z] = [1 + roll() * 3, 1 + roll() * 2]
  if (roll() < 0.5) doc.voids.v = { id: 'v', levelId: 'up', nodes: [{ x, z }, { x: x + 1.5, z: z + roll() }, { x: x + 1, z: z + 2 }], railing: false, railingFinish: DEFAULT_FINISH.steel() }
  return doc
}

/** how many odd houses are tried (3,000 held when this was written) */
const ODD = 50
const SAVED = ['cottage', 'glass-box', 'split-house', 'split-level', 'turned', 'v44']
const saved = (name: string): HouseDoc => {
  const doc = parseDoc(readFileSync(`reference/${name}.json`, 'utf8'))
  if (doc instanceof Error) throw doc
  return doc
}

interface Asked {
  cuts: Vec2[][]
  beside: Vec2[][]
  through: Vec2[][]
  runs: readonly RunLookup[]
}
/** The slab as SlabMesh draws it from these: its triangles, their texture, and that of its faces told apart. */
function drawn(view: HouseDoc, levelId: string, outline: Vec2[], owned: OwnedHole[], { cuts, beside, through, runs }: Asked) {
  const { positions, uvs, groups, open, sides } = slabTriangles(outline, [...owned.map(({ ring }) => ring), ...cuts], -SLAB_THICKNESS, AUTO_FLOOR_Y, beside, through)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  groups.forEach(({ start, count }, i) => geometry.addGroup(start, count, i))
  geometry.computeVertexNormals()
  const lift = levelBase(view, levelId)
  uprightFaceUVs(geometry, 1, { lift, runs })
  const stretches = sideStretches(sides, wallLines(view, levelId), owned)
  const faces = facesIn(geometry, stretches)
  const faced = facedGeometry(geometry, sides, stretches, faces, faces.map((_, i) => 1 + (i % 2)), lift, runs)
  const numbers = (one: BufferGeometry) => ['position', 'normal', 'uv'].map((name) => one.getAttribute(name).array)
  return { open, whole: numbers(geometry), faced: numbers(faced) }
}

/** What roomSlabCuts gave before it left out the rooms clear of this one: each other room alone with it, whose order stays. */
const everyRoomsCuts = (rooms: Parameters<typeof roomSlabCuts>[0], index: number): Vec2[][] =>
  rooms.flatMap((other, j) => {
    if (j === index) return []
    // Far off, a room was its outline, and for a later room the earlier one's slab as well.
    const [cut] = j < index ? [roomSlabCuts([other, rooms[index]], 1)] : [roomSlabCuts([rooms[index], other], 0)]
    return cut.length ? cut : apart(other.polygon, rooms[index].polygon) ? [[...other.polygon], ...(j < index ? [[...other.slab]] : [])] : []
  })
const apart = (a: readonly Vec2[], b: readonly Vec2[]) =>
  (['x', 'z'] as const).some((axis) => Math.min(...a.map((p) => p[axis])) > Math.max(...b.map((p) => p[axis])) || Math.min(...b.map((p) => p[axis])) > Math.max(...a.map((p) => p[axis])))
const besideNear = nearSides()
const throughNear = nearSides()

/** Every room's slab of the house drawn from all of its storey and from what is by it; how much each was asked of. */
function compare(doc: HouseDoc) {
  const view = houseView(doc)
  const count = { slabs: 0, open: 0, all: 0, near: 0, runs: 0, runsNear: 0 }
  for (const [i, { id }] of view.levels.entries()) {
    if (i === 0) continue
    const [here, below] = [levelRuns(view, id), levelRuns(view, view.levels[i - 1].id)]
    const all = { beside: floorWallBodies(view, id), through: throughWallBodies(view, id), runs: [here.walls, below.walls, here.edges].flatMap(({ runs }) => runs) }
    const holes = [...ownedStairHoles(view, id), ...ownedVoidHoles(view, id)]
    const outlines = levelSlabOutlines(view, id)
    const rooms = roomsFor(view, id).map(({ polygon }, k) => ({ polygon, slab: outlines[k] }))
    for (const [k, outline] of outlines.entries()) {
      const cuts = roomSlabCuts(rooms, k)
      const { sides } = slabTriangles(outline, [...holes.map(({ ring }) => ring), ...cuts], -SLAB_THICKNESS, AUTO_FLOOR_Y)
      const near = { cuts, beside: besideNear(all.beside, sides), through: throughNear(all.through, sides), runs: runsNear(view, id, sides, LEDGE).runs }
      const was = drawn(view, id, outline, holes, { ...all, cuts: everyRoomsCuts(rooms, k) })
      expect(drawn(view, id, outline, holes, near)).toEqual(was)
      count.slabs++
      count.open += +was.open
      count.all += all.beside.length + all.through.length
      count.near += near.beside.length + near.through.length
      const faces = (runs: readonly RunLookup[]) => runs.reduce((sum, one) => sum + one.faces.length, 0)
      count.runs += faces(all.runs)
      count.runsNear += faces(near.runs)
    }
  }
  return count
}

describe('a slab drawn from what is by its sides alone', () => {
  it('is the slab drawn from all of its storey, in every saved house', () => {
    const counts = SAVED.map((name) => compare(saved(name)))
    const slabs = counts.reduce((sum, count) => sum + count.slabs, 0)
    // Few of them have rooms upstairs; the odd houses below have the rest.
    expect(slabs).toBeGreaterThanOrEqual(4)
  })

  it('and in fifty odd ones, from far less', () => {
    const sum = { slabs: 0, open: 0, all: 0, near: 0, runs: 0, runsNear: 0 }
    for (let seed = 1; seed <= ODD; seed++) {
      const count = compare(odd(seed))
      for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += count[key]
    }
    expect(sum.slabs).toBeGreaterThan(ODD * 3)
    expect(sum.open).toBeGreaterThan(ODD)
    expect(sum.near).toBeLessThan(sum.all * 0.6)
    expect(sum.runsNear).toBeLessThan(sum.runs * 0.4)
  })
})

it('what was found for the sides of a slab is not kept for another house, nor for its next picture', () => {
  const square = slabTriangles([{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 7 }, { x: 0, z: 7 }], [], -SLAB_THICKNESS, AUTO_FLOOR_Y).sides
  const [beside, through] = [nearSides(), nearSides()]
  const found = new Map<string, number>()
  let kept = 0
  let last: unknown[] = []
  for (let seed = 1; seed <= 60; seed++) {
    // Each house twice over: as it is, then from its text with nothing changed.
    for (const doc of [odd(seed), odd(seed)]) {
      const view = houseView(doc)
      const by = [beside(floorWallBodies(view, 'up'), square), through(throughWallBodies(view, 'up'), square), runsNear(view, 'up', square, LEDGE)]
      const anew = structuredClone(square)
      const runs = runsNear(view, 'up', anew, LEDGE)
      expect(by.slice(0, 2)).toEqual([nearSides()(floorWallBodies(view, 'up'), anew), nearSides()(throughWallBodies(view, 'up'), anew)])
      expect((by[2] as typeof runs).key).toBe(runs.key)
      expect((by[2] as typeof runs).runs.map(({ faces }) => faces)).toEqual(runs.runs.map(({ faces }) => faces))
      kept += by.filter((one, i) => one === last[i]).length
      last = by
      found.set(runs.key, seed)
    }
  }
  // The second of each pair gave the very same objects, and the houses are not one and the same.
  expect(kept).toBeGreaterThanOrEqual(180)
  expect(found.size).toBeGreaterThan(20)
})

describe('what is left of the walls’ rests', () => {
  /** the least distance of two parallel lines with all of it between them */
  const width = (ring: readonly Vec2[]) =>
    Math.min(
      ...ring.flatMap((p) =>
        ring.map((q) => {
          const length = Math.hypot(q.x - p.x, q.z - p.z)
          const off = ring.map((r) => ((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)) / length)
          return length < 1e-9 ? Infinity : Math.max(...off) - Math.min(...off)
        }),
      ),
    )

  it('has no piece, and no tail of one, narrower than the clipper can tell', () => {
    const count = { pieces: 0, tips: 0, narrowest: Infinity }
    for (let seed = 1; seed <= 4 * ODD; seed++)
      for (const left of wallRests(odd(seed)).values())
        for (const [outline] of left) {
          count.pieces++
          count.narrowest = Math.min(count.narrowest, width(outline))
          outline.forEach((corner, i) => {
            const [p, q] = [outline.at(i - 1)!, outline[(i + 1) % outline.length]]
            const sharp = (p.x - corner.x) * (q.x - corner.x) + (p.z - corner.z) * (q.z - corner.z) > 0
            if (sharp && width([p, corner, q]) < 0.00014) count.tips++
          })
        }
    expect(count.pieces).toBeGreaterThan(300)
    expect(count.tips).toBe(0)
    expect(count.narrowest).toBeGreaterThan(0.00014)
  })
})

describe('the slabs of an upper storey as drawn', () => {
  let rig: Rig
  beforeEach(() => vi.stubGlobal('window', new EventTarget()))
  afterEach(async () => {
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })
  const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))
  /** the drawn shapes of the upper storey's slabs */
  const slabs = () =>
    rig
      .find(isMesh)
      .filter((mesh: Mesh) => Array.isArray(mesh.material) && 'room' in (pickOf(mesh) ?? {}))
      .map(({ geometry }) => geometry)

  it('makes anew only the slabs beside it', async () => {
    useHouse.getState().load(grid(5, 4))
    useUI.setState({ tool: 'select', activeLevelId: 'up', cutaway: 'up' })
    rig = await mountScene(createElement('group', null, createElement(WallMeshes), createElement(FloorsLayer)))
    await settle()
    const before = new Set(slabs())
    expect(before.size).toBe(20)
    // The wall between two rooms in the middle, moved along with the ends it has to itself: it now stands off the grid.
    await act(async () => useHouse.getState().commit('a wall moved', (d) => {
      const one = d.walls['up-x2-2']
      one.a.z += 0.7
      one.b.z += 0.7
    }))
    await settle()
    const after = slabs()
    const made = after.filter((geometry) => !before.has(geometry)).length
    expect(made).toBeGreaterThan(0)
    // The two rooms it parts, those at its ends, and those whose walls ran on in one line with it: all 20 were, before.
    expect(made).toBeLessThanOrEqual(10)
  })

  const mounted = async () => {
    useUI.setState({ tool: 'select', activeLevelId: 'up', cutaway: 'up' })
    rig = await mountScene(createElement('group', null, createElement(WallMeshes), createElement(FloorsLayer)))
    await settle()
  }
  const numbers = () =>
    slabs()
      .map((geometry) => ['position', 'uv'].map((name) => Array.from(geometry.getAttribute(name).array, (v) => Math.round(v * 1e4) / 1e4 + 0).join()).join('|'))
      .sort()

  it('are those of the house loaded anew, whatever they read is changed', async () => {
    const steps: [what: string, change: ((doc: HouseDoc) => void) | 'undo' | 'redo'][] = [
      ['a wall let go elsewhere', (d) => void ((d.walls['up-x1-1'].a.z += 0.4), (d.walls['up-x1-1'].b.z += 0.4))],
      ['undone', 'undo'],
      ['done again', 'redo'],
      ['a wall thicker', (d) => void (d.walls['up-z1-0'].thickness = 0.35)],
      ['a wall off its line', (d) => void (d.walls['up-z2-0'].offset = 0.08)],
      ['a wall bent', (d) => void (d.walls['up-x0-0'].bulge = 0.5)],
      ['a wall too low to stop a slab', (d) => void (d.walls['up-z0-1'].height = 0.02)],
      ['a wall hidden', (d) => void (d.walls['up-z2-1'].hidden = true)],
      ['shown again', 'undo'],
      ['a door in a wall', (d) => void (d.openings.door = { id: 'door', wallId: 'up-x2-1', offset: 2, flip: false, frame: DEFAULT_FINISH.wall(), leaf: DEFAULT_FINISH.wall(), ...structuredClone(OPENING_PRESETS.door) } as HouseDoc['openings'][string])],
      ['the door along its wall', (d) => void (d.openings.door.offset = 1.2)],
      ['a wall below thicker', (d) => void (d.walls['ground-x1-1'].thickness = 0.4)],
      ['a wall below up through the floor', (d) => void (d.walls['ground-x2-0'].height = 4)],
      ['a wall below moved', (d) => void ((d.walls['ground-z1-1'].a.x += 0.3), (d.walls['ground-z1-1'].b.x += 0.3))],
      ['a solid railing along a room', (d) => void (d.railings.r = { id: 'r', levelId: 'up', nodes: [{ x: 0.1, z: 3.5 }, { x: 3.9, z: 3.5 }], kind: 'solid', height: 1, finish: DEFAULT_FINISH.steel() })],
      ['the railing gone', (d) => void delete d.railings.r],
      ['a hole', (d) => void (d.voids.v = { id: 'v', levelId: 'up', nodes: [{ x: 1, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 2 }], railing: false, railingFinish: DEFAULT_FINISH.steel() })],
      ['the hole moved to a wall', (d) => void d.voids.v.nodes.forEach((node) => (node.x += 1.4))],
      ['a wall gone, two rooms one', (d) => void delete d.walls['up-z1-1']],
      ['the storey below higher', (d) => void (d.levels[0].height = 3.1)],
      ['a wall painted', (d) => void (d.walls['up-x0-2'].finish = { left: { kind: 'plaster', color: '#aa3300' }, right: { kind: 'brick', color: '#3300aa' } })],
      ['and set back again', 'undo'],
      // A long wall on from a corner at a shallow turn: the pattern runs round it, so along the room beside it moves on, and no slab does.
      ['a long wall on from a corner', (d) => void (d.walls.on = { ...wall('on', [12, 0, 21, 3]), levelId: 'up' })],
      ['that wall longer', (d) => void (d.walls.on.b = { x: 21, z: 4 })],
      ['that wall gone', (d) => void delete d.walls.on],
    ]
    const kepts: [what: string, slabs: string[], house: string][] = []
    useHouse.getState().load(grid(3, 2))
    await mounted()
    for (const [what, change] of steps) {
      await act(async () => {
        const store = useHouse.getState()
        if (change === 'undo') store.undo()
        else if (change === 'redo') store.redo()
        else store.commit(what, change)
      })
      await settle()
      const kept = numbers()
      // The same house from its text, so nothing kept by object or by house is found again.
      kepts.push([what, kept, JSON.stringify(useHouse.getState().doc)])
    }
    for (const [what, kept, house] of kepts) {
      await rig.unmount()
      useHouse.getState().load(JSON.parse(house) as HouseDoc)
      await mounted()
      expect(numbers(), what).toEqual(kept)
    }
    // Most of the steps change some slab: undone, hidden or painted ones may give one that was there before.
    expect(new Set(kepts.map(([, kept]) => kept.join())).size).toBeGreaterThanOrEqual(14)
  })
})
