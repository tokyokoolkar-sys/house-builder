// v18: what reads red in a room (SPEC v18 rule 10).
import { describe, expect, it } from 'vitest'
import type { Furniture, FurnitureKind, HouseDoc, Vec2 } from '../../core/types'
import { addOpening, docWith } from '../walls/testDocs'
import { clashesOf } from './clashes'
import { newFurniture } from './furnitureKinds'

/** A 4 × 3 room; its walls are 0.15 thick, so its inner faces are at x 0.075 and 3.925, z 0.075 and 2.925. */
const IN = 0.075
const room = (): HouseDoc => docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] })

function put(doc: HouseDoc, id: string, kind: FurnitureKind, at: Vec2, change: Partial<Furniture> = {}): Furniture {
  const piece = { ...newFurniture(kind, at, 'ground'), id, ...change }
  doc.furniture[id] = piece
  return piece
}

const red = (doc: HouseDoc) => {
  const found = clashesOf(doc, 'ground')
  return { bodies: [...found.bodies].sort(), zones: Object.fromEntries([...found.zones].map(([id, sides]) => [id, [...sides].sort()])) }
}
const clear = { bodies: [], zones: {} }

describe('clashesOf', () => {
  it('finds nothing wrong with a bed in a room corner, and drops the side against the wall', () => {
    const doc = room()
    put(doc, 'bed', 'bed-double', { x: IN + 0.6, z: IN + 1 })
    expect(red(doc)).toEqual(clear)
    expect([...clashesOf(doc, 'ground').dropped.get('bed')!]).toEqual(['left'])
  })

  it('reds a WC front zone facing a door 0.5 m away, and one 0.7 m away only for the door', () => {
    // The WC stands in the door's passage, so its side zones are red too.
    const doc = addOpening(room(), 'door', 'n', 2)
    put(doc, 'wc', 'wc', { x: 2, z: 2.925 - 0.5 - 0.35 })
    expect(red(doc).zones.wc).toContain('front')
    const far = addOpening(room(), 'door', 'n', 2)
    put(far, 'wc', 'wc', { x: 2, z: 2.925 - 0.7 - 0.35 })
    expect(red(far).zones.wc).toContain('front')
    const noDoor = room()
    put(noDoor, 'wc', 'wc', { x: 2, z: 2.925 - 0.7 - 0.35 })
    expect(red(noDoor)).toEqual(clear)
  })

  it('takes a wall cabinet over a run as no clash', () => {
    const doc = room()
    put(doc, 'run', 'kitchen-run', { x: 2, z: IN + 0.3 })
    put(doc, 'upper', 'wall-cabinet', { x: 2, z: IN + 0.175 })
    expect(red(doc)).toEqual(clear)
  })

  it('takes two runs butted end to end as no clash', () => {
    const doc = room()
    put(doc, 'a', 'kitchen-run', { x: 1, z: IN + 0.3 }, { width: 1.2 })
    put(doc, 'b', 'kitchen-run', { x: 2.2, z: IN + 0.3 }, { width: 1.2 })
    expect(red(doc)).toEqual(clear)
  })

  it('lets a bedside table stand in a bed side zone', () => {
    const doc = room()
    put(doc, 'bed', 'bed-double', { x: 2, z: IN + 1 })
    put(doc, 'table', 'bedside-table', { x: 2 + 0.6 + 0.225, z: IN + 0.2 })
    expect(red(doc)).toEqual(clear)
  })

  it('reds a sofa pushed 5 cm into a wall', () => {
    const doc = room()
    put(doc, 'sofa', 'sofa-3', { x: 2, z: IN - 0.05 + 0.45 })
    expect(red(doc).bodies).toEqual(['sofa'])
  })

  it('reds two bodies that overlap in plan and in height, not a piece barely touching', () => {
    const doc = room()
    put(doc, 'a', 'wardrobe', { x: 1, z: 1.5 })
    put(doc, 'b', 'wardrobe', { x: 1.8, z: 1.5 })
    expect(red(doc).bodies).toEqual(['a', 'b'])
    doc.furniture.b.at = { x: 2.005, z: 1.5 }
    expect(clashesOf(doc, 'ground').bodies.size).toBe(2) // the same doc object: memoised
    const moved = { ...doc, furniture: { ...doc.furniture, b: { ...doc.furniture.b, at: { x: 2.005, z: 1.5 } } } }
    expect(red(moved).bodies).toEqual([])
  })

  it('does not red a run for a window in the wall in front of it', () => {
    const doc = addOpening(room(), 'window', 's', 2, 'windowSmall')
    put(doc, 'run', 'kitchen-run', { x: 2, z: IN + 0.3 })
    // A window in the wall the run faces, its face just past the run's zone (0.075 + 0.6 + 0.9): a window is no doorway.
    const facing = addOpening(docWith({ s: [0, 0, 4, 0], n: [4, 1.7, 0, 1.7] }), 'window', 'n', 2, 'windowSmall')
    put(facing, 'run', 'kitchen-run', { x: 2, z: IN + 0.3 })
    expect(red(doc)).toEqual(clear)
    expect(red(facing)).toEqual(clear)
  })

  it('takes a 3 cm gap beside a side zone as flush, a 30 cm one as red', () => {
    const near = room()
    put(near, 'bed', 'bed-double', { x: IN + 0.03 + 0.6, z: IN + 1 })
    expect(red(near)).toEqual(clear)
    const far = room()
    put(far, 'bed', 'bed-double', { x: IN + 0.3 + 0.6, z: IN + 1 })
    expect(red(far)).toEqual({ bodies: [], zones: { bed: ['left'] } })
  })

  it('reds a zone with another body in it, and leaves hidden pieces out', () => {
    const doc = room()
    put(doc, 'wardrobe', 'wardrobe', { x: 2, z: IN + 0.3 })
    put(doc, 'desk', 'desk', { x: 2, z: IN + 0.6 + 0.3 + 0.3 })
    expect(red(doc).zones).toEqual({ wardrobe: ['front'] })
    doc.furniture.desk.hidden = true
    expect(red({ ...doc })).toEqual(clear)
  })

  it('works out a level of 30 pieces quickly, and once per house', () => {
    const doc = docWith({ s: [0, 0, 12, 0], e: [12, 0, 12, 8], n: [12, 8, 0, 8], w: [0, 8, 0, 0], m: [6, 0, 6, 8] })
    addOpening(doc, 'door', 'm', 4)
    const kinds: FurnitureKind[] = ['bed-double', 'wardrobe', 'sofa-3', 'kitchen-run', 'wc', 'dining-table-4', 'dining-chair', 'fridge']
    for (let i = 0; i < 30; i++) put(doc, `p${i}`, kinds[i % kinds.length], { x: 0.8 + (i % 6) * 1.9, z: 0.9 + Math.floor(i / 6) * 1.5 }, { rotationDeg: (i * 45) % 360 })
    clashesOf({ ...doc }, 'ground') // warm up
    const start = performance.now()
    const found = clashesOf(doc, 'ground')
    const took = performance.now() - start
    // ~1 ms here; loose, so a slow machine does not fail it
    expect(took).toBeLessThan(50)
    expect(clashesOf(doc, 'ground')).toBe(found)
  })
})
