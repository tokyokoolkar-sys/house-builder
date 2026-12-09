import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { shapeLocalGeometry } from '../features/shapes/geometry'
import { CUT_CACHE_SIZE, csgReady, cutGeometry, cutGeometryCached, loadManifold, solidInfo } from './csg'
import type { FreeShape, FreeShapeKind } from './types'

/** The signed volume of a closed mesh's triangles; positive when they face outward. */
function volume(geometry: BufferGeometry): number {
  const p = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const corners = index ? index.count : p.count
  const at = (i: number) => (index ? index.getX(i) : i)
  let six = 0
  for (let i = 0; i < corners; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)]
    six +=
      p.getX(a) * (p.getY(b) * p.getZ(c) - p.getZ(b) * p.getY(c)) -
      p.getY(a) * (p.getX(b) * p.getZ(c) - p.getZ(b) * p.getX(c)) +
      p.getZ(a) * (p.getX(b) * p.getY(c) - p.getY(b) * p.getX(c))
  }
  return six / 6
}

const box = (x: number, y: number, z: number, at: [number, number, number] = [0, 0, 0]) =>
  new BoxGeometry(x, y, z).translate(...at)

/** The faces in each material group, by group. */
function trianglesByGroup(geometry: BufferGeometry): Record<number, number> {
  const counts: Record<number, number> = {}
  for (const { count, materialIndex = 0 } of geometry.groups) counts[materialIndex] = (counts[materialIndex] ?? 0) + count / 3
  return counts
}

const shapeOf = (kind: FreeShapeKind, mode: FreeShape['mode'] = 'solid'): FreeShape => ({
  id: kind,
  levelId: 'ground',
  kind,
  mode,
  at: { x: 0, z: 0 },
  lift: 0,
  size: { x: 1, y: 1.2, z: 0.8 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
  ...(kind === 'prism' ? { outline: [{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }, { x: 0.5, z: 1 }, { x: 0, z: 1.5 }, { x: -0.5, z: 1 }] } : {}),
})

beforeAll(async () => {
  await loadManifold()
})

describe('loadManifold', () => {
  it('loads once and says so', async () => {
    expect(csgReady()).toBe(true)
    await expect(loadManifold()).resolves.toBeUndefined()
  })
})

describe('cutGeometry', () => {
  it('takes a box out of a box, leaving the right volume', () => {
    const wall = box(6, 3, 0.15, [0, 1.5, 0])
    const hole = box(1, 1, 0.5, [0, 1.5, 0])
    const cut = cutGeometry(wall, [hole])
    if (cut instanceof Error) throw cut
    expect(volume(cut)).toBeCloseTo(6 * 3 * 0.15 - 1 * 1 * 0.15, 5)
    expect(cut.getAttribute('normal')).toBeDefined()
  })

  it('takes several cutters at once', () => {
    const cut = cutGeometry(box(6, 3, 0.15, [0, 1.5, 0]), [box(1, 1, 0.5, [-2, 1.5, 0]), box(1, 1, 0.5, [2, 1.5, 0])])
    if (cut instanceof Error) throw cut
    expect(volume(cut)).toBeCloseTo(2.7 - 2 * 0.15, 5)
  })

  it("keeps the target's material groups, and the faces a cut opens get group 0", () => {
    // BoxGeometry has six groups, one per face; two materials: the ±z faces (4, 5) are 1, the rest 0.
    const wall = box(6, 3, 0.15, [0, 1.5, 0])
    for (const group of wall.groups) group.materialIndex = group.materialIndex! >= 4 ? 1 : 0
    const cut = cutGeometry(wall, [box(1, 1, 0.5, [0, 1.5, 0])])
    if (cut instanceof Error) throw cut
    const groups = trianglesByGroup(cut)
    expect(Object.keys(groups).sort()).toEqual(['0', '1'])
    // The four sides of the hole are new faces: group 0, facing along x or y.
    const normal = cut.getAttribute('normal')
    const zFaces = { 0: 0, 1: 0 }
    for (const { start, count, materialIndex = 0 } of cut.groups) {
      for (let i = start; i < start + count; i += 3) if (Math.abs(normal.getZ(i)) > 0.99) zFaces[materialIndex as 0 | 1] += 1
    }
    // Every face across z is still the wall's own (group 1); group 0 holds the ends, top, bottom and the hole's sides.
    expect(zFaces[0]).toBe(0)
    expect(zFaces[1]).toBeGreaterThan(0)
    expect(groups[0]).toBeGreaterThanOrEqual(8 + 8)
  })

  it('puts the faces a cut opens in the group asked for', () => {
    const wall = box(6, 3, 0.15, [0, 1.5, 0])
    wall.clearGroups()
    const cut = cutGeometry(wall, [box(1, 1, 0.5, [0, 1.5, 0])], { cutFaceGroup: 3 })
    if (cut instanceof Error) throw cut
    expect(trianglesByGroup(cut)[3]).toBe(8)
  })

  it('returns an Error for a target that is not closed, and throws nothing', () => {
    const open = box(6, 3, 0.15, [0, 1.5, 0])
    // Drops the last face (two triangles): the box is open on one side.
    open.setIndex(Array.from(open.getIndex()!.array).slice(0, -6))
    const cut = cutGeometry(open, [box(1, 1, 0.5)])
    expect(cut).toBeInstanceOf(Error)
    expect((cut as Error).message).toMatch(/not a closed solid/)
  })

  it('returns an Error for a cutter with a collapsed face', () => {
    const sheet = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 2, 0, 0], 3))
    expect(cutGeometry(box(1, 1, 1), [sheet])).toBeInstanceOf(Error)
  })

  it('cuts nothing away from a target the cutter misses', () => {
    const cut = cutGeometry(box(1, 1, 1), [box(1, 1, 1, [5, 0, 0])])
    if (cut instanceof Error) throw cut
    expect(volume(cut)).toBeCloseTo(1, 6)
  })

  it('puts the faces each cutter opens in its own group, when asked per cutter', () => {
    const wall = box(6, 3, 0.15, [0, 1.5, 0])
    wall.clearGroups()
    const cut = cutGeometry(wall, [box(1, 1, 0.5, [-2, 1.5, 0]), box(1, 1, 0.5, [2, 1.5, 0])], { cutFaceGroups: [4, 5] })
    if (cut instanceof Error) throw cut
    expect(trianglesByGroup(cut)).toMatchObject({ 4: 8, 5: 8 })
    // Group 4's faces are round the first hole (x < 0), group 5's round the second.
    const position = cut.getAttribute('position')
    for (const { start, count, materialIndex } of cut.groups.filter((g) => g.materialIndex !== 0)) {
      for (let i = start; i < start + count; i++) expect(Math.sign(position.getX(i))).toBe(materialIndex === 4 ? -1 : 1)
    }
  })

  it('lays the faces a cutter opens with metres on the axis plane they face, and keeps the target its own', () => {
    // A wall's uvs: metres along it (x, from 10) and up it (y).
    const wall = box(6, 3, 0.15, [0, 1.5, 0])
    const p = wall.getAttribute('position')
    for (let i = 0; i < p.count; i++) wall.getAttribute('uv').setXY(i, p.getX(i) + 10, p.getY(i))
    const cut = cutGeometry(wall, [box(1, 1, 0.5, [0.25, 1.5, 0])])
    if (cut instanceof Error) throw cut
    const position = cut.getAttribute('position')
    const uv = cut.getAttribute('uv')
    const normal = cut.getAttribute('normal')
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-5
    let opened = 0
    for (let t = 0; t < position.count; t += 3) {
      const centre = [0, 1, 2].map((axis) => (position.getComponent(t, axis) + position.getComponent(t + 1, axis) + position.getComponent(t + 2, axis)) / 3)
      const inHole = Math.abs(centre[0] - 0.25) <= 0.5 + 1e-5 && Math.abs(centre[1] - 1.5) <= 0.5 + 1e-5 && Math.abs(centre[2]) < 0.075 - 1e-5
      for (let i = t; i < t + 3; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
        // The wall's own faces keep theirs; the hole's sides face x (laid on z, y) or y (laid on x, z).
        if (!inHole) expect(Math.abs(normal.getZ(i)) < 0.99 || (near(uv.getX(i), x + 10) && near(uv.getY(i), y))).toBe(true)
        else if (Math.abs(normal.getX(i)) > 0.99) expect(near(uv.getX(i), z) && near(uv.getY(i), y)).toBe(true)
        else expect(near(uv.getX(i), x) && near(uv.getY(i), z)).toBe(true)
      }
      if (inHole) opened++
    }
    expect(opened).toBe(8)
  })
})

describe('the six shape kinds', () => {
  const kinds: FreeShapeKind[] = ['box', 'cylinder', 'wedge', 'cone', 'sphere', 'prism']
  it.each(kinds)('%s is a closed solid of genus 0, wound outward', (kind) => {
    for (const mode of ['solid', 'cut'] as const) {
      const geometry = shapeLocalGeometry(shapeOf(kind, mode))
      const info = solidInfo(geometry)
      if (info instanceof Error) throw info
      expect(info.genus).toBe(0)
      expect(info.volume).toBeGreaterThan(0)
      expect(volume(geometry)).toBeCloseTo(info.volume, 6)
    }
  })

  it.each(kinds)('%s cuts a block', (kind) => {
    const block = box(4, 4, 4, [0, 0.5, 0])
    const shape = shapeLocalGeometry(shapeOf(kind))
    const cut = cutGeometry(block, [shape])
    if (cut instanceof Error) throw cut
    expect(volume(cut)).toBeCloseTo(64 - volume(shape), 4)
  })

  it('a welded three.js box is the same solid', () => {
    const info = solidInfo(mergeVertices(box(1, 2, 3).deleteAttribute('normal').deleteAttribute('uv')))
    if (info instanceof Error) throw info
    expect(info.volume).toBeCloseTo(6, 6)
  })
})

describe('cutGeometryCached', () => {
  it('gives back the same geometry for the same key and cutters, without cutting again', () => {
    const target = box(2, 2, 2)
    const cutter = box(1, 1, 3)
    const first = cutGeometryCached('same', target, [cutter])
    expect(first).toBeInstanceOf(BufferGeometry)
    expect(cutGeometryCached('same', target, [cutter])).toBe(first)
  })

  it('cuts again, disposing the old result, when the cutters change', () => {
    const target = box(2, 2, 2)
    const first = cutGeometryCached('moved', target, [box(1, 1, 3)]) as BufferGeometry
    const disposed = vi.fn()
    first.addEventListener('dispose', disposed)
    const second = cutGeometryCached('moved', target, [box(1, 1, 3, [0.2, 0, 0])])
    expect(second).not.toBe(first)
    expect(disposed).toHaveBeenCalledOnce()
  })

  it('cuts again when the groups asked for change, and remembers them', () => {
    const target = box(2, 2, 2)
    target.clearGroups()
    const cutter = box(1, 1, 3)
    const first = cutGeometryCached('groups', target, [cutter], { cutFaceGroups: [4] }) as BufferGeometry
    expect(cutGeometryCached('groups', target, [cutter], { cutFaceGroups: [4] })).toBe(first)
    const second = cutGeometryCached('groups', target, [cutter], { cutFaceGroups: [5] }) as BufferGeometry
    expect(second).not.toBe(first)
    expect(trianglesByGroup(second)[5]).toBe(8)
  })

  it(`keeps at most ${CUT_CACHE_SIZE} entries, dropping and disposing the least recently used`, () => {
    const target = box(2, 2, 2)
    const cutter = box(1, 1, 3)
    const oldest = cutGeometryCached('lru-0', target, [cutter]) as BufferGeometry
    const kept = cutGeometryCached('lru-1', target, [cutter]) as BufferGeometry
    const disposed = vi.fn()
    oldest.addEventListener('dispose', disposed)
    for (let i = 2; i < CUT_CACHE_SIZE + 1; i++) {
      cutGeometryCached(`lru-${i}`, target, [cutter])
      // lru-1 is used again and again, so it is never the least recent.
      cutGeometryCached('lru-1', target, [cutter])
    }
    expect(disposed).toHaveBeenCalledOnce()
    expect(cutGeometryCached('lru-1', target, [cutter])).toBe(kept)
    expect(cutGeometryCached('lru-0', target, [cutter])).not.toBe(oldest)
  })
})
