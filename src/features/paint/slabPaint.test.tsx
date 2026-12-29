// v56 (SPEC v56 rule 4): the brush on the sides of a slab: one edge or one rim at a time, the wall where its paint shows there, and
// the storey card for all of them at once.
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Raycaster, Vector3, type Material, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadManifold } from '../../core/csg'
import { emptyDoc } from '../../core/doc'
import { resetSlabEdge, setPartColor } from '../../core/finishEdit'
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { pickHit } from '../../scene/highlight/pickMeshes'
import { FloorsLayer } from '../floors/FloorsLayer'
import { facedSlab } from '../floors/slabFaces'
import { slabEdgeFor } from '../floors/materials'
import { levelSlabEdgePart } from '../floors/slabEdge'
import { SlabEdgeRow } from '../floors/SlabEdgeRow'
import { resetRooms } from '../rooms/roomEdit'
import { roomSelectionAt } from '../rooms/roomFinish'
import { at, wall } from '../walls/testDocs'
import { isMesh, mountScene, type Rig } from '../walls/testRig'
import { WallMeshes } from '../walls/WallMeshes'
import { paintStroke, partLabel, pickedUp, type Brush } from './brush'
import { useBrush } from './brushStore'
import { PaintLayer } from './PaintTool'
import { underBrush } from './underBrush'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const CHALK = DEFAULT_FINISH.wall()
const RED: WallFinish = { kind: 'brick', color: '#aa2200' }
const BLUE: WallFinish = { kind: 'wood', color: '#0022aa' }
const stone: Brush = { family: 'wall', kind: 'stone', color: 'sage', colourOnly: false }
const STONE = { kind: 'stone', color: 'sage' }
const square = (x: number, z: number) => [at(x - 0.5, z - 0.5), at(x + 0.5, z - 0.5), at(x + 0.5, z + 0.5), at(x - 0.5, z + 0.5)]
const [N, E] = [at(0, -1), at(1, 0)]

/** Three storeys of 8 x 6 m, the first floor in two rooms, with two openings, a stair, a balcony and a cut right through. */
function house(): HouseDoc {
  const doc = emptyDoc()
  const box = [at(-4, -3), at(4, -3), at(4, 3), at(-4, 3)]
  for (const id of ['l1', 'l2']) doc.levels.push({ id, height: 2.8 })
  for (const { id: levelId } of doc.levels)
    box.forEach((a, i) => {
      const b = box[(i + 1) % 4]
      doc.walls[`${levelId}-${i}`] = { ...wall('', [a.x, a.z, b.x, b.z]), id: `${levelId}-${i}`, levelId, finish: { left: i % 2 ? BLUE : RED, right: CHALK } }
    })
  doc.walls.mid = { ...wall('mid', [0, -3, 0, 3]), levelId: 'l1' }
  const hole = (id: string, x: number) => ({ id, levelId: 'l1', nodes: square(x, 2), railing: false, railingFinish: DEFAULT_FINISH.steel() })
  doc.voids = { a: hole('a', -2), b: hole('b', 2) }
  doc.stairs.s = { id: 's', levelId: 'ground', at: at(-3.4, -1.5), dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
  doc.floors.f = { id: 'f', levelId: 'l1', nodes: [at(4, -2), at(6, -2), at(6, 2), at(4, 2)], finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: CHALK }
  doc.shapes.c = { id: 'c', levelId: 'ground', kind: 'box', mode: 'cut', at: at(2, 0), lift: 1, size: { x: 0.8, y: 6, z: 0.8 }, rotation: { yaw: 0, pitch: 0, roll: 0 }, finish: CHALK } satisfies FreeShape
  return doc
}

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map(({ label }) => label)
let rig: Rig
const settle = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))))

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  await loadManifold()
  useHouse.getState().load(house())
  useUI.setState({ tool: 'paint', activeLevelId: 'l2', cutaway: 'up' })
  rig = await mountScene(<><WallMeshes /><FloorsLayer /><PaintLayer /></>)
  await settle()
  await settle()
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  useBrush.setState({ stroke: [] })
  useUI.setState({ tool: 'select' })
  vi.unstubAllGlobals()
})

/** What is under the brush on level `levelId`'s slab at (x, z), seen from `out` metres off, or by a ray from a point along a way. */
function under(x: number, z: number, out: Vec2, levelId = 'l1') {
  const from = new Vector3(x + out.x, levelBase(doc(), levelId) - 0.1, z + out.z)
  return underBrush(doc(), pickHit(new Raycaster(from, new Vector3(-out.x, 0, -out.z).normalize()), scene()))
}
const scene = () => {
  let top = rig.find(isMesh)[0].parent!
  while (top.parent) top = top.parent
  return top
}
/** The finish a slab's face is drawn in where a ray first meets it: which of the wall materials it is. */
function worn(x: number, z: number, out: Vec2): string | undefined {
  const from = new Vector3(x + out.x, levelBase(doc(), 'l1') - 0.1, z + out.z)
  const hit = pickHit(new Raycaster(from, new Vector3(-out.x, 0, -out.z).normalize()), scene())!
  const [found] = new Raycaster(from, new Vector3(-out.x, 0, -out.z).normalize()).intersectObject(hit.mesh)
  const drawn = ((found.object as Mesh).material as Material[])[found.face!.materialIndex]
  return (['stone', 'plaster', 'brick', 'wood'] as const).find((kind) => slabEdgeFor({ kind, color: kind === 'stone' ? 'sage' : 'chalk' }) === drawn)
}
const paint = (...targets: ReturnType<typeof under>[]) => act(async () => void paintStroke(targets.map(({ target }) => target!), stone))
/** the rim of an opening of `square`, its north side, from inside */
const rim = (x: number, z: number) => under(x, z - 0.5, at(0, 0.3))
/** every single paint there is */
const own = () => ({
  rooms: Object.values(doc().rooms).flatMap(({ edge }) => (edge ? [edge] : [])),
  floors: Object.values(doc().floors).flatMap(({ edge }) => (edge ? [edge] : [])),
  voids: Object.values(doc().voids).flatMap(({ id, rim: worn }) => (worn ? [id] : [])),
  stairs: Object.values(doc().stairs).flatMap(({ id, rim: worn }) => (worn ? [id] : [])),
  cuts: Object.values(doc().shapes).flatMap(({ rims }) => Object.keys(rims ?? {})),
})
const none = { rooms: [], floors: [], voids: [], stairs: [], cuts: [] }
/** the west room's slab from below, past the ground's ceiling: its own edge and underside */
const west = () => {
  const mesh = rig.find(isMesh).find((one) => one.userData.pick?.room?.levelId === 'l1' && Array.isArray(one.material) && new Raycaster(new Vector3(-1, 0.5, -2.5), new Vector3(0, 1, 0)).intersectObject(one).length)!
  return underBrush(doc(), pickHit(new Raycaster(new Vector3(-1, levelBase(doc(), 'l1') - 0.201, -2.5), new Vector3(0, 1, 0)), mesh))
}

describe('the brush on a slab (rule 4)', () => {
  it('on an edge that wears its wall it paints that side of the wall, and nothing of the slab', async () => {
    const hit = under(-2, -3, N)
    expect(partLabel(doc(), hit.target!)).toBe('Wall · Side A')
    await paint(hit)
    expect([doc().walls['l1-0'].finish.left, doc().walls['l1-1'].finish.left]).toEqual([STONE, BLUE])
    expect(own()).toEqual(none)
    expect(labels()).toEqual(['Paint 1 part'])
  })

  it('on a rim it paints that one alone', async () => {
    expect([rim(-2, 2), rim(2, 2), rim(2, 0), rim(2, 0)].map(({ target }) => partLabel(doc(), target!))).toEqual(['Opening · Rim', 'Opening · Rim', 'Cut · Rim', 'Cut · Rim'])
    await paint(rim(-2, 2))
    expect(own()).toEqual({ ...none, voids: ['a'] })
    // The cut goes through two slabs: a rim in each.
    await paint(under(2, -0.4, at(0, 0.3), 'l2'))
    expect(own()).toEqual({ ...none, voids: ['a'], cuts: ['2'] })
    const stair = under(-1.5, -2, at(0, 0.3))
    expect(partLabel(doc(), stair.target!)).toBe('Stair · Rim')
    await paint(stair)
    expect(own()).toEqual({ ...none, voids: ['a'], cuts: ['2'], stairs: ['s'] })
    // Drawn so at once: a stair is left out of what much of the house is kept by.
    expect([worn(-1.5, -2, at(0, 0.3)), worn(-2, 1.5, at(0, 0.3)), worn(2, 1.5, at(0, 0.3))]).toEqual(['stone', 'stone', 'plaster'])
    expect(doc().levels.some((level) => level.slabEdge)).toBe(false)
  })

  it("on a slab's own edge, or its underside, it paints that slab alone, and its rims with no paint of their own follow", async () => {
    await paint(under(6, 0, E))
    expect(own()).toEqual({ ...none, floors: [STONE] })
    expect(partLabel(doc(), under(6, 0, E).target!)).toBe('Floor · Slab edge')
    const hit = west()
    expect(partLabel(doc(), hit.target!)).toBe('Room · Slab edge')
    await paint(hit)
    expect(own()).toEqual({ ...none, floors: [STONE], rooms: [STONE] })
    expect(pickedUp(doc(), rim(-2, 2).target!)).toMatchObject(STONE)
    expect(pickedUp(doc(), rim(2, 2).target!)).toMatchObject(CHALK)
    // Painted, that edge is its own: no longer the wall's.
    expect(partLabel(doc(), under(-2, -3, N).target!)).toBe('Room · Slab edge')
    expect(partLabel(doc(), under(2, -3, N).target!)).toBe('Wall · Side A')
  })

  it('a pick-up gives what the edge or rim shows, texture and all, and commits nothing', async () => {
    const textured = { ...RED, texture: { id: 'oak_veneer_01', scale: 2, turn: 1 as const } }
    await act(async () => useHouse.getState().commit('t', (draft) => void Object.assign(draft, { levels: draft.levels.map((level) => (level.id === 'l1' ? { ...level, slabEdge: textured } : level)) })))
    for (const hit of [rim(-2, 2), under(-2, -3, N), under(6, 0, E)]) expect(pickedUp(doc(), hit.target!)).toEqual({ family: 'wall', kind: 'brick', color: '#aa2200', texture: { ...textured.texture, color: '#aa2200' } })
    expect(labels()).toEqual(['t'])
  })

  it('a stroke over an edge, a rim and a wall is one undo step', async () => {
    await paint(rim(-2, 2), rim(2, 2), under(6, 0, E), under(-2, -3, N), under(-2.5, -3, N))
    expect(labels()).toEqual(['Paint 4 parts'])
    useHouse.getState().undo()
    expect(own()).toEqual(none)
  })

  it('leaves a locked opening, and the edge a locked wall paints, and says so', async () => {
    await act(async () => useHouse.getState().commit('lock', (draft) => {
      draft.voids.a.locked = true
      draft.walls['l1-0'].locked = true
    }))
    expect([rim(-2, 2), under(-2, -3, N)]).toEqual(Array(2).fill({ target: null, locked: true, slab: true }))
    expect(rim(2, 2).locked).toBe(false)
  })

  it('fills only the faces it paints: a rim alone, a wall with the edge under it', async () => {
    const fills = async (hit: ReturnType<typeof under>) => {
      await act(async () => useBrush.setState({ stroke: [hit.target!] }))
      const boxes = rig.find(isMesh).filter((mesh) => mesh.renderOrder === 1 && mesh.parent?.name === 'paint-fill').map((mesh) => {
        mesh.geometry.computeBoundingBox()
        return mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix)
      })
      return boxes.map(({ min, max }) => [min.x, max.x, min.z, max.z].map((v) => Math.round(v * 100) / 100))
    }
    expect(await fills(rim(-2, 2))).toEqual([[-2.5, -1.5, 1.5, 2.5]])
    const north = await fills(under(-2, -3, N))
    expect(north.length).toBeGreaterThan(1)
    for (const [, , low, high] of north) expect([low, high]).toEqual([-3.08, -3.08])
  })

  it('in a house of one paint, whose slabs are drawn in one piece, it tells edge, rim, cut and wall apart all the same', async () => {
    await act(async () => useHouse.getState().commit('plain', (draft) => {
      for (const one of Object.values(draft.walls)) one.finish = { left: CHALK, right: CHALK }
      draft.floors.f.nodes = square(20, 0)
    }))
    await settle()
    // The west room's, which the cut leaves alone; the other is carved, and so drawn in its pieces.
    const slabs = rig.find(isMesh).filter((one) => one.userData.pick?.room?.levelId === 'l1' && Array.isArray(one.material))
    expect(slabs.map((one) => !!facedSlab(one.geometry)).sort()).toEqual([false, true])
    const name = (hit: ReturnType<typeof under>) => partLabel(doc(), hit.target!)
    expect([under(-2, -3, N), under(4, 2.5, E), under(2, -0.4, at(0, 0.3), 'l2')].map(name)).toEqual(['Wall · Side A', 'Wall · Side A', 'Cut · Rim'])
    expect([rim(-2, 2), rim(2, 2), west()].map(name)).toEqual(['Opening · Rim', 'Opening · Rim', 'Room · Slab edge'])
    expect([under(-2, -3, N), under(4, 2.5, E), under(-4, 0, at(-1, 0))].map(({ target }) => target!.key)).toEqual(['wall:l1-0:sideA', 'wall:l1-1:sideA', 'wall:l1-3:sideA'])
    await act(async () => useBrush.setState({ stroke: [rim(-2, 2).target!] }))
    const [fill, ...more] = rig.find(isMesh).filter((mesh) => mesh.parent?.name === 'paint-fill')
    fill.geometry.computeBoundingBox()
    const { min, max } = fill.geometry.boundingBox!
    expect([more.length, min.x, max.x, min.z, max.z]).toEqual([0, -2.5, -1.5, 1.5, 2.5])
  })

  it('finds nothing on the sides and the underside of a glass slab, and leaves the storey as it is', async () => {
    await act(async () => useHouse.getState().commit('glass', (draft) => void (draft.floors.f.finish = { kind: 'glass', color: 'chalk' } as never)))
    const below = pickHit(new Raycaster(new Vector3(5, levelBase(doc(), 'l1') - 1, 0), new Vector3(0, 1, 0)), scene())
    expect(below!.part).toBe('slabEdge')
    for (const hit of [under(6, 0, E), underBrush(doc(), below)]) expect(hit).toEqual({ target: null, locked: false, slab: true })
    // The room beside it takes paint as ever, its own edge alone.
    await paint(rim(-2, 2))
    expect([doc().levels[1].slabEdge, own().voids]).toEqual([undefined, ['a']])
  })
})

describe('the storey card (rule 4)', () => {
  const everything = () => paint(rim(-2, 2), rim(2, 0), under(2, -0.4, at(0, 0.3), 'l2'), under(-1.5, -2, at(0, 0.3)), under(6, 0, E), west())
  /** The row as drawn: static rendering reads a store's initial state, so the house is put there for the moment. */
  const chosen = () => {
    const initial = useHouse.getInitialState()
    const kept = initial.doc
    initial.doc = doc()
    const html = renderToStaticMarkup(<SlabEdgeRow levelId="l1" />)
    initial.doc = kept
    return /aria-pressed="(true|false)"[^>]*>Same as walls and ceiling/.exec(html)?.[1]
  }

  it('paints every edge and rim on its storey in one undo step, those with a paint of their own too', async () => {
    await everything()
    const before = own()
    expect(before).toMatchObject({ voids: ['a'], stairs: ['s'], cuts: ['1', '2'] })
    await act(async () => void setPartColor(levelSlabEdgePart('l1'), 'rose'))
    expect(own()).toEqual({ ...none, cuts: ['2'] })
    expect(doc().levels.map(({ slabEdge }) => slabEdge?.color)).toEqual([undefined, 'rose', undefined])
    expect(labels()).toEqual(['Paint 6 parts', 'Slab edge colour'])
    await act(async () => useHouse.getState().undo())
    expect(own()).toEqual(before)
  })

  it('the same colour picked again still takes the single ones', async () => {
    await act(async () => void setPartColor(levelSlabEdgePart('l1'), 'rose'))
    expect(setPartColor(levelSlabEdgePart('l1'), 'rose')).toBe(false)
    await paint(rim(-2, 2))
    await act(async () => void expect(setPartColor(levelSlabEdgePart('l1'), 'rose')).toBe(true))
    expect(own()).toEqual(none)
  })

  it('"Same as walls and ceiling" is chosen while nothing is painted, and takes everything off in one step', async () => {
    expect([chosen(), resetSlabEdge('l1')]).toEqual(['true', false])
    await paint(rim(-2, 2))
    expect(chosen()).toBe('false')
    await act(async () => void expect(resetSlabEdge('l1')).toBe(true))
    expect([chosen(), own(), labels()]).toEqual(['true', none, ['Paint 1 part', 'Slab edge reset']])
    await everything()
    await act(async () => void setPartColor(levelSlabEdgePart('l1'), 'rose'))
    expect(chosen()).toBe('false')
    await act(async () => void resetSlabEdge('l1'))
    expect([chosen(), own(), doc().levels[1].slabEdge]).toEqual(['true', { ...none, cuts: ['2'] }, undefined])
  })
})

describe('what else touches them', () => {
  it("resetting a room leaves its slab's edge", async () => {
    await paint(west())
    const room = () => roomSelectionAt(doc(), 'l1', at(-1, -2.5))!
    expect(resetRooms(room().id)).toBe(false)
    await act(async () => useHouse.getState().commit('floor', (draft) => void (draft.rooms[room().id].floor = { kind: 'carpet', color: 'rose' })))
    expect(resetRooms(room().id)).toBe(true)
    expect(Object.values(doc().rooms)).toMatchObject([{ floor: DEFAULT_FINISH.floor(), edge: STONE }])
  })
})
