import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { FreeShape, HouseDoc, Wall } from '../../core/types'
import { arcLength } from '../walls/arc'
import { CUT_PRISM_OVERSHOOT, shapeLocalGeometry, shapePose, shapeWorldGeometry } from './geometry'

const plaster = { kind: 'plaster', color: 'chalk' } as const

function shape(patch: Partial<FreeShape> = {}): FreeShape {
  return {
    id: 's',
    levelId: 'ground',
    kind: 'box',
    mode: 'solid',
    at: { x: 2, z: -1 },
    lift: 0.5,
    size: { x: 1, y: 2, z: 3 },
    rotation: { yaw: 0, pitch: 0, roll: 0 },
    finish: plaster,
    ...patch,
  }
}

const wall = (patch: Partial<Wall> = {}): Wall => ({
  id: 'w',
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: plaster, right: plaster },
  ...patch,
})

function house(walls: Wall[] = []): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 2.8 })
  for (const w of walls) doc.walls[w.id] = w
  return doc
}

const bounds = (geometry: ReturnType<typeof shapeLocalGeometry>) => new Box3().setFromBufferAttribute(geometry.getAttribute('position') as never)
const where = (doc: HouseDoc, s: FreeShape, local: [number, number, number]) => new Vector3(...local).applyMatrix4(shapePose(doc, s))
const close = (v: Vector3, x: number, y: number, z: number) => {
  expect(v.x).toBeCloseTo(x, 6)
  expect(v.y).toBeCloseTo(y, 6)
  expect(v.z).toBeCloseTo(z, 6)
}

describe('shapeLocalGeometry', () => {
  it('centres every kind on x and z with its bottom at y = 0, indexed', () => {
    for (const kind of ['box', 'cylinder', 'wedge', 'cone', 'sphere'] as const) {
      const geometry = shapeLocalGeometry(shape({ kind }))
      expect(geometry.getIndex()).not.toBeNull()
      const box = bounds(geometry)
      close(box.min, -0.5, 0, -1.5)
      close(box.max, 0.5, 2, 1.5)
    }
  })

  it('slopes a wedge from full height at -z to nothing at +z', () => {
    const position = shapeLocalGeometry(shape({ kind: 'wedge' })).getAttribute('position')
    for (let i = 0; i < position.count; i++) if (position.getY(i) > 1e-9) expect(position.getZ(i)).toBeCloseTo(-1.5, 6)
  })

  it('puts a cone point up', () => {
    const position = shapeLocalGeometry(shape({ kind: 'cone' })).getAttribute('position')
    const top = Array.from({ length: position.count }, (_, i) => i).filter((i) => position.getY(i) > 1.99)
    expect(top).toHaveLength(1)
    expect([position.getX(top[0]), position.getZ(top[0])]).toEqual([0, 0])
  })

  it('extrudes a prism out of its face when solid, and into the wall (a little past the face) when a cut', () => {
    const outline = [{ x: -0.5, z: 1 }, { x: 0.5, z: 1 }, { x: 0, z: 2 }]
    const solid = bounds(shapeLocalGeometry(shape({ kind: 'prism', outline, size: { x: 1, y: 1, z: 0.3 } })))
    close(solid.min, -0.5, 0, 0)
    close(solid.max, 0.5, 1, 0.3)
    const cut = bounds(shapeLocalGeometry(shape({ kind: 'prism', mode: 'cut', outline, size: { x: 1, y: 1, z: 0.3 } })))
    expect(cut.min.z).toBeCloseTo(-0.3, 6)
    expect(cut.max.z).toBeCloseTo(CUT_PRISM_OVERSHOOT, 6)
  })
})

describe('shapePose', () => {
  it('stands a free shape at its point, lifted above its level floor', () => {
    close(where(house(), shape(), [0, 0, 0]), 2, 0.5, -1)
    // The upper level's floor is the ground's height plus its slab: 3 + 0.2.
    close(where(house(), shape({ levelId: 'l1' }), [0, 0, 0]), 2, 3.7, -1)
  })

  it('turns by yaw, then pitch, then roll, about the bottom centre', () => {
    // Pitched a quarter, the top centre tips forward to +z.
    close(where(house(), shape({ rotation: { yaw: 0, pitch: Math.PI / 2, roll: 0 } }), [0, 1, 0]), 2, 0.5, 0)
    // Rolled a quarter, local +y tips to -x.
    close(where(house(), shape({ rotation: { yaw: 0, pitch: 0, roll: Math.PI / 2 } }), [0, 1, 0]), 1, 0.5, -1)
    // Yawed a quarter, local +x turns to -z (three.js: positive turns +x toward -z seen from above).
    close(where(house(), shape({ rotation: { yaw: Math.PI / 2, pitch: 0, roll: 0 } }), [1, 0, 0]), 2, 0.5, -2)
  })

  it('centres an attached box in its straight wall at the offset, along the wall, ignoring its own at and yaw', () => {
    const doc = house([wall({ a: { x: 0, z: 0 }, b: { x: 0, z: 4 } })])
    const s = shape({ attach: { wallId: 'w', offset: 1, side: 'left' }, rotation: { yaw: 1, pitch: 0, roll: 0 } })
    close(where(doc, s, [0, 0, 0]), 0, 0.5, 1)
    // Local +x runs a→b, along +z.
    const along = where(doc, s, [1, 0, 0])
    close(along, 0, 0.5, 2)
  })

  it('clamps the offset to the wall', () => {
    const doc = house([wall()])
    close(where(doc, shape({ attach: { wallId: 'w', offset: 9, side: 'left' } }), [0, 0, 0]), 4, 0.5, 0)
  })

  it('puts an attached prism on the face of its side, local +z out of that face', () => {
    const doc = house([wall()])
    const outline = [{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }, { x: 0, z: 1 }]
    const half = WALL_THICKNESS / 2
    // a→b runs along +x, so the left normal is (0, -1) and the right one (0, 1).
    const right = shape({ kind: 'prism', outline, attach: { wallId: 'w', offset: 1, side: 'right' } })
    close(where(doc, right, [0, 0, 0]), 1, 0.5, half)
    close(where(doc, right, [0, 0, 1]), 1, 0.5, half + 1)
    const left = shape({ kind: 'prism', outline, attach: { wallId: 'w', offset: 1, side: 'left' } })
    close(where(doc, left, [0, 0, 0]), 1, 0.5, -half)
    close(where(doc, left, [0, 0, 1]), 1, 0.5, -half - 1)
  })

  it('follows a curved wall: the arc point and its tangent', () => {
    // Bulge 1 bows the middle toward the chord's left, (0, -1).
    const curved = wall({ bulge: 1 })
    const doc = house([curved])
    const s = shape({ attach: { wallId: 'w', offset: arcLength(curved) / 2, side: 'left' } })
    close(where(doc, s, [0, 0, 0]), 2, 0.5, -1)
    // The tangent at the middle is along the chord.
    const along = where(doc, s, [1, 0, 0])
    close(along, 3, 0.5, -1)
  })

  it('stands a shape whose wall is gone where it is stored', () => {
    close(where(house(), shape({ attach: { wallId: 'gone', offset: 1, side: 'left' } }), [0, 0, 0]), 2, 0.5, -1)
  })
})

describe('shapeWorldGeometry', () => {
  it('is the local solid in its pose', () => {
    const box = bounds(shapeWorldGeometry(house(), shape()))
    close(box.min, 1.5, 0.5, -2.5)
    close(box.max, 2.5, 2.5, 0.5)
  })
})
