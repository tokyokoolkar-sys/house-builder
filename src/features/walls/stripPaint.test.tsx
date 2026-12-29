// v56 (SPEC v56 rule 1): the foot of an upper wall under its floor, the strip, wears that wall's own paint.
import { act } from 'react'
import { Raycaster, Vector3, type Material, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { partOf, pickOf, type PartName } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Side, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { pickHit } from '../../scene/highlight/pickMeshes'
import { FloorsLayer } from '../floors/FloorsLayer'
import { paintStroke, targetAt } from '../paint/brush'
import { wallMaterial } from './materials'
import { docWith, type Ends } from './testDocs'
import { isMesh, mountScene, type Rig } from './testRig'
import { WallMeshes } from './WallMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | undefined
beforeEach(() => void vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  vi.unstubAllGlobals()
})

const BRICK: WallFinish = { kind: 'brick', color: 'sage' }
const WOOD: WallFinish = { kind: 'wood', color: 'rose' }
const STONE: WallFinish = { kind: 'stone', color: 'sky' }
const CONCRETE: WallFinish = { kind: 'concrete', color: 'ink' }
/** the floor upstairs */
const FLOOR = WALL_HEIGHT + SLAB_THICKNESS

/** These walls upstairs (over a ground floor of `ground`), each brick on its left and wood on its right. */
function upstairs(walls: Record<string, Ends>, ground: Record<string, Ends> = {}): HouseDoc {
  const doc = docWith({ ...walls, ...ground })
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  for (const id of Object.keys(walls)) Object.assign(doc.walls[id], { levelId: 'l1', finish: { left: BRICK, right: WOOD } })
  return doc
}

async function draw(doc: HouseDoc, tool: 'select' | 'paint' = 'select') {
  useHouse.getState().load(doc)
  useUI.setState({ tool, selection: null, selected: [], cutaway: 'up', activeLevelId: 'l1', toasts: [] })
  rig = await mountScene(
    <>
      <WallMeshes />
      <FloorsLayer />
    </>,
  )
  await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))))
}

interface Face {
  points: Vector3[]
  uvs: [number, number][]
  normal: Vector3
  material: Material
  part: PartName | undefined
}

/** The upright faces drawn for a wall, in the house, with their material, part and texture coordinates. */
function facesOf(id: string): Face[] {
  return rig!.find(isMesh).flatMap((mesh: Mesh) => {
    const tag = pickOf(mesh)
    if (!tag || !('selection' in tag) || tag.selection.id !== id) return []
    const position = mesh.geometry.getAttribute('position')
    const uv = mesh.geometry.getAttribute('uv')
    const index = mesh.geometry.getIndex()
    const groups = Array.isArray(mesh.material) && mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: index ? index.count : position.count, materialIndex: 0 }]
    return groups.flatMap(({ start, count, materialIndex = 0 }) =>
      Array.from({ length: count / 3 }, (_, i) => [0, 1, 2].map((k) => (index ? index.getX(start + i * 3 + k) : start + i * 3 + k))).flatMap((at): Face[] => {
        const points = at.map((k) => new Vector3().fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld))
        const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]))
        if (normal.length() < 1e-9) return []
        normal.normalize()
        if (Math.abs(normal.y) > 0.5) return []
        const material = Array.isArray(mesh.material) ? mesh.material[materialIndex] : mesh.material
        return [{ points, uvs: at.map((k): [number, number] => [uv.getX(k), uv.getY(k)]), normal, material, part: partOf({ object: mesh, face: { materialIndex } as never }) }]
      }),
    )
  })
}
const low = (face: Face) => Math.min(...face.points.map((p) => p.y))
/** what of a wall is under its floor */
const stripOf = (id: string) => facesOf(id).filter((face) => low(face) < FLOOR - 1e-6)
const facing = (faces: Face[], n: Vec2) => faces.filter(({ normal }) => normal.x * n.x + normal.z * n.z > 0.95)

const LONE = { w: [0, 0, 4, 0] as Ends }
/** the left of a wall along +x faces -z */
const LEFT: Vec2 = { x: 0, z: -1 }
const RIGHT: Vec2 = { x: 0, z: 1 }

/** Both sides of the strip under w wear these, and are these parts. */
function sidesWear(left: WallFinish, right: WallFinish, parts: [PartName, PartName] = ['sideA', 'sideB']) {
  const strip = stripOf('w')
  for (const [n, finish, part] of [[LEFT, left, parts[0]], [RIGHT, right, parts[1]]] as const) {
    const faces = facing(strip, n)
    expect(faces.length).toBeGreaterThan(0)
    for (const face of faces) {
      expect(face.material).toBe(wallMaterial(finish))
      expect(face.part).toBe(part)
    }
  }
}

/** Where the strip meets the wall, along the wall's floor, both show the same spot of a texture. */
function runsOn(id: string) {
  const wall = facesOf(id).filter((face) => low(face) >= FLOOR - 1e-6)
  let met = 0
  for (const face of stripOf(id)) {
    face.points.forEach((p, k) => {
      if (Math.abs(p.y - FLOOR) > 1e-6) return
      for (const other of wall) {
        if (other.normal.dot(face.normal) < 0.999 || other.material !== face.material) continue
        // The texture's coordinates run evenly over a flat face: where p lies in the other's, whether or not it has a corner there.
        const [a, b, c] = other.points
        const area = b.clone().sub(a).cross(c.clone().sub(a))
        if (Math.abs(p.clone().sub(a).dot(other.normal)) > 1e-4) continue
        const share = (q: Vector3, r: Vector3) => q.clone().sub(p).cross(r.clone().sub(p)).dot(area) / area.lengthSq()
        const [s, t, u] = [share(b, c), share(c, a), share(a, b)]
        if (Math.min(s, t, u) < -1e-4) continue
        met++
        for (const axis of [0, 1] as const) expect(s * other.uvs[0][axis] + t * other.uvs[1][axis] + u * other.uvs[2][axis]).toBeCloseTo(face.uvs[k][axis], 3)
      }
    })
  }
  expect(met).toBeGreaterThan(1)
}

describe('SPEC v56 rule 1: the strip under an upper wall', () => {
  it('wears each side of its wall, and its ends the finish of the ends', async () => {
    const doc = upstairs(LONE)
    await draw(doc)
    sidesWear(BRICK, WOOD)
    // Unpainted, the ends follow side A of a lone wall.
    for (const n of [{ x: 1, z: 0 }, { x: -1, z: 0 }]) for (const face of facing(stripOf('w'), n)) expect([face.material, face.part]).toEqual([wallMaterial(BRICK), 'ends'])
    runsOn('w')
    await act(async () => useHouse.getState().commit('Ends', (draft) => void (draft.walls.w.ends = STONE)))
    expect(facing(stripOf('w'), { x: 1, z: 0 }).length).toBeGreaterThan(0)
    for (const face of facing(stripOf('w'), { x: 1, z: 0 })) expect(face.material).toBe(wallMaterial(STONE))
  })

  it.each([0.1, 0.9])('wears its lower band, %s m high', async (height) => {
    const doc = upstairs(LONE)
    doc.walls.w.band = { left: { height, finish: CONCRETE } }
    await draw(doc)
    sidesWear(CONCRETE, WOOD, ['bandA', 'sideB'])
    for (const face of facing(stripOf('w'), { x: 1, z: 0 })) expect(face.material).toBe(wallMaterial(CONCRETE))
  })

  it('where only part of it shows, beside a room or over a floor under one end', async () => {
    // A room upstairs under half the wall: the slab fills the strip there.
    const doc = upstairs({ ...LONE, a: [0, 0, 0, 3], b: [0, 3, 2, 3], c: [2, 3, 2, 0] }, { g: [0, 0, 4, 0] })
    delete doc.walls.w
    Object.assign(doc.walls, upstairs({ w1: [0, 0, 2, 0], w: [2, 0, 4, 0] }).walls)
    doc.floors.f = { id: 'f', levelId: 'l1', nodes: [{ x: 3, z: -1 }, { x: 5, z: -1 }, { x: 5, z: 1 }, { x: 3, z: 1 }], finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: DEFAULT_FINISH.wall() }
    await draw(doc)
    const strip = stripOf('w')
    const reach = (faces: Face[]) => [Math.min(...faces.flatMap((f) => f.points.map((p) => p.x))), Math.max(...faces.flatMap((f) => f.points.map((p) => p.x)))]
    expect(reach(facing(strip, LEFT))[1]).toBeCloseTo(3, 3)
    sidesWear(BRICK, WOOD)
    runsOn('w')
  })

  it('a hair of it along a T, a curved wall and a wall at a slant', async () => {
    const doc = upstairs({ w: [0, 0, 4, 0], stem: [4, 0, 4, 3], on: [4, 0, 8, 0], slant: [8, 0, 10, 2] })
    await draw(doc)
    for (const id of ['w', 'stem', 'on', 'slant']) {
      for (const face of stripOf(id)) expect([wallMaterial(BRICK), wallMaterial(WOOD)]).toContain(face.material)
      runsOn(id)
    }
    await rig!.unmount()
    const bent = upstairs(LONE)
    bent.walls.w.bulge = 0.8
    await draw(bent)
    sidesWear(BRICK, WOOD)
    runsOn('w')
  })

  it('takes the brush for that side of its wall, and a click for its wall', async () => {
    await draw(upstairs(LONE), 'paint')
    const from = (z: number) => {
      const ray = new Raycaster(new Vector3(2, FLOOR - 0.1, z), new Vector3(0, 0, -Math.sign(z)))
      rig!.find(isMesh)
      let scene = rig!.find(isMesh)[0].parent!
      while (scene.parent) scene = scene.parent
      return pickHit(ray, scene)!
    }
    for (const [z, part, side] of [[-3, 'sideA', 'left'], [3, 'sideB', 'right']] as [number, PartName, Side][]) {
      const hit = from(z)
      expect(hit.part).toBe(part)
      expect(hit.tag).toMatchObject({ selection: { kind: 'wall', id: 'w' } })
      const target = targetAt(useHouse.getState().doc, hit.tag, hit.part, hit.point)!
      expect(target.finish.read(useHouse.getState().doc)).toEqual(side === 'left' ? BRICK : WOOD)
      await act(async () => void paintStroke([target], { family: 'wall', kind: 'stone', color: 'sky', colourOnly: false }))
      expect(useHouse.getState().doc.walls.w.finish[side]).toEqual(STONE)
    }
    sidesWear(STONE, STONE)
  })
})
