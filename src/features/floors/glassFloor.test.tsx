// v24d (SPEC v24 F1, rules 1-4, 6): a drawn floor finished in glass is clear, casts and takes no shadow, has glass sides,
// and a floor laid over a void stands on it. The void still cuts the automatic slab under it.
import { Texture, type BufferGeometry, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID, SLAB_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { FloorShape, HouseDoc, Vec2 } from '../../core/types'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { heightAt, walkWorld } from '../../scene/walk/walker'
import { rect } from '../voids/testDocs'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { FloorsLayer } from './FloorsLayer'
import { floorMaterial, GLASS_RENDER_ORDER } from './materials'

// There is no canvas to paint the textures on here.
vi.mock('./textures', () => ({
  floorTexture: () => new Texture(),
  floorThumbnail: () => '',
}))
vi.mock('@react-three/drei', async (importOriginal) => ({ ...(await importOriginal<typeof import('@react-three/drei')>()), Html: () => null }))

const GROUND_HEIGHT = 2.5
const BASE = GROUND_HEIGHT + SLAB_THICKNESS
const ROOM: Vec2[] = [
  { x: -4, z: -4 },
  { x: 4, z: -4 },
  { x: 4, z: 4 },
  { x: -4, z: 4 },
]
const glassMaterial = floorMaterial(DEFAULT_FINISH.floor('glass'))
const oakMaterial = floorMaterial(DEFAULT_FINISH.floor('oak'))

/** A 2.5 m ground and a 3 m level above, each with the same 8 m square room. */
function twoStoreys(): HouseDoc {
  const doc = docWith({})
  doc.levels = [
    { id: GROUND_LEVEL_ID, height: GROUND_HEIGHT },
    { id: 'l1', height: 3 },
  ]
  for (const levelId of [GROUND_LEVEL_ID, 'l1']) {
    ROOM.forEach((a, i) => {
      const b = ROOM[(i + 1) % 4]
      doc.walls[`${levelId}${i}`] = {
        id: `${levelId}${i}`,
        levelId,
        a,
        b,
        bulge: 0,
        finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
      }
    })
  }
  return doc
}

/** A drawn floor on a level, finished as given, over the square x and z in -2..2. */
function drawn(id: string, levelId: string, kind: FloorShape['finish']['kind']): FloorShape {
  return {
    id,
    levelId,
    finish: DEFAULT_FINISH.floor(kind),
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
    nodes: rect(-2, -2, 2, 2).map(({ x, z }) => ({ x, z })),
  }
}

/** A void on the level's slab, under the middle 2 m of the floor. */
const VOID = rect(-1, -1, 1, 1)

let rig: Rig

async function open(activeLevelId: string, doc: HouseDoc) {
  useHouse.getState().load(doc)
  useUI.getState().setTool('select')
  useUI.setState({ activeLevelId })
  rig = await mountScene(<FloorsLayer />)
}

const materialsOf = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material])
const glassMeshes = () => rig.find(isMesh).filter((m) => materialsOf(m).includes(glassMaterial))

/** The area of the faces that point up, in square metres. */
function upArea(mesh: Mesh): number {
  const geometry = mesh.geometry as BufferGeometry
  const p = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const count = index ? index.count : p.count
  const at = (i: number) => (index ? index.getX(i) : i)
  let area = 0
  for (let i = 0; i < count; i += 3) {
    const a = at(i)
    const b = at(i + 1)
    const c = at(i + 2)
    const ux = p.getX(b) - p.getX(a)
    const uy = p.getY(b) - p.getY(a)
    const uz = p.getZ(b) - p.getZ(a)
    const vx = p.getX(c) - p.getX(a)
    const vy = p.getY(c) - p.getY(a)
    const vz = p.getZ(c) - p.getZ(a)
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const length = Math.hypot(nx, ny, nz)
    if (length > 0 && ny / length > 0.99) area += length / 2
  }
  return area
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({ tool: 'select', editing: false, selection: null, hoveredNode: null, toasts: [], activeLevelId: GROUND_LEVEL_ID })
})
afterEach(async () => {
  await rig?.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the glass floor material (SPEC v24 rule 1)', () => {
  it('is one clear, see-through material, the same object every time', () => {
    expect(floorMaterial(DEFAULT_FINISH.floor('glass'))).toBe(glassMaterial)
    expect(floorMaterial({ kind: 'glass', color: '#000000' })).toBe(glassMaterial)
    expect(glassMaterial.transparent).toBe(true)
    expect(glassMaterial.opacity).toBe(0.3)
    expect(glassMaterial.depthWrite).toBe(false)
    expect(glassMaterial.map).toBeNull()
  })

  it('leaves every other floor finish as it was', () => {
    expect(oakMaterial.transparent).toBe(false)
    expect(oakMaterial.map).not.toBeNull()
  })
})

describe('a glass floor drawn on an upper level (SPEC v24 rules 1-3)', () => {
  it('is drawn in glass on every face, casts and takes no shadow, and draws after the opaque things', async () => {
    const doc = twoStoreys()
    doc.floors.g = drawn('g', 'l1', 'glass')
    await open('l1', doc)
    const [glass] = glassMeshes()
    expect(glass).toBeDefined()
    expect(materialsOf(glass)).toEqual([glassMaterial, glassMaterial])
    expect(glass.castShadow).toBe(false)
    expect(glass.receiveShadow).toBe(false)
    expect(glass.renderOrder).toBe(GLASS_RENDER_ORDER)
  })

  it('keeps an oak floor as it was: shadows on, drawn in its own order', async () => {
    const doc = twoStoreys()
    doc.floors.o = drawn('o', 'l1', 'oak')
    await open('l1', doc)
    const oak = rig.find(isMesh).filter((m) => materialsOf(m)[0] === oakMaterial && !!m.userData && m.geometry)
    const [slab] = oak.filter((m) => Array.isArray(m.material))
    expect(slab.castShadow).toBe(true)
    expect(slab.receiveShadow).toBe(true)
    expect(slab.renderOrder).toBe(0)
    expect(glassMeshes()).toHaveLength(0)
  })
})

describe('a glass floor on the ground (SPEC v24 rule 1)', () => {
  it('is drawn in glass, takes no shadow, and draws after the opaque things', async () => {
    const doc = twoStoreys()
    doc.floors.g = drawn('g', GROUND_LEVEL_ID, 'glass')
    await open(GROUND_LEVEL_ID, doc)
    const [glass] = glassMeshes()
    expect(glass.material).toBe(glassMaterial)
    expect(glass.receiveShadow).toBe(false)
    expect(glass.renderOrder).toBe(GLASS_RENDER_ORDER)
  })
})

describe('a glass floor over a void (SPEC v24 rules 4 and 6)', () => {
  /** The automatic slab's top area on the upper level: its oak top, not the glass floor. */
  const slabTopArea = () => rig.find(isMesh).filter((m) => Array.isArray(m.material) && m.material[0] === oakMaterial).reduce((sum, m) => sum + upArea(m), 0)

  it('the void still cuts the automatic slab under the glass, and the glass keeps its full outline', async () => {
    const plain = twoStoreys()
    plain.floors.g = drawn('g', 'l1', 'glass')
    await open('l1', plain)
    const whole = slabTopArea()
    rig.unmount()
    groundSubscribers.clear()

    const holed = twoStoreys()
    holed.floors.g = drawn('g', 'l1', 'glass')
    holed.voids.v = { id: 'v', levelId: 'l1', nodes: VOID, railing: false, railingFinish: DEFAULT_FINISH.steel() }
    await open('l1', holed)
    expect(slabTopArea()).toBeCloseTo(whole - 4, 3)
    const box = worldBox(glassMeshes()[0])
    expect(box.min.x).toBeCloseTo(-2)
    expect(box.max.x).toBeCloseTo(2)
    expect(box.min.z).toBeCloseTo(-2)
    expect(box.max.z).toBeCloseTo(2)
  })

  // v24d (SPEC v24 rule 4): the walker cuts a drawn upper floor only by the stairs below, as the drawing does, so a
  // floor laid over a void carries the walker at the level's floor height. Over a void with no floor, it falls through.
  it('the walker stands on a glass floor laid over a void, at the level floor height', () => {
    const glass = twoStoreys()
    glass.voids.v = { id: 'v', levelId: 'l1', nodes: VOID, railing: false, railingFinish: DEFAULT_FINISH.steel() }
    glass.floors.g = drawn('g', 'l1', 'glass')
    expect(heightAt(walkWorld(glass), 0, 0, Infinity)).toBeCloseTo(BASE, 6)
    expect(heightAt(walkWorld(glass), 1.5, 1.5, Infinity)).toBeCloseTo(BASE, 6)
  })

  it('the walker stands on an oak floor laid over a void too', () => {
    const oak = twoStoreys()
    oak.voids.v = { id: 'v', levelId: 'l1', nodes: VOID, railing: false, railingFinish: DEFAULT_FINISH.steel() }
    oak.floors.o = drawn('o', 'l1', 'oak')
    expect(heightAt(walkWorld(oak), 0, 0, Infinity)).toBeCloseTo(BASE, 6)
  })

  it('the walker falls through a void with no floor over it', () => {
    const bare = twoStoreys()
    bare.voids.v = { id: 'v', levelId: 'l1', nodes: VOID, railing: false, railingFinish: DEFAULT_FINISH.steel() }
    expect(heightAt(walkWorld(bare), 0, 0, Infinity)).toBeCloseTo(0, 6)
  })
})

describe('a glass room upstairs (SPEC v43 J3 f)', () => {
  /** The level above's square room, its floor finished as given. */
  const finished = (kind: FloorShape['finish']['kind']) => {
    const doc = twoStoreys()
    doc.rooms.r = { id: 'r', levelId: 'l1', at: { x: 0, z: 0 }, floor: DEFAULT_FINISH.floor(kind), ceiling: { kind: 'paint', color: 'white' } } as never
    return doc
  }
  const reach = (material: unknown) => Math.max(...rig.find(isMesh).filter((m) => materialsOf(m).includes(material as never)).map((m) => worldBox(m).max.x))

  it('has its slab stand 2 mm past the walls’ outer faces, where another room’s slab is flush with them', async () => {
    await open('l1', finished('glass'))
    expect(reach(glassMaterial)).toBeCloseTo(4.077, 6)
    await rig.unmount()
    await open('l1', finished('oak'))
    expect(reach(oakMaterial)).toBeCloseTo(4.075, 6)
  })
})
