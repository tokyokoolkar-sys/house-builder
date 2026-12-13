// v24 (SPEC 24c H12): a hanging wall meets only furniture whose top passes its bottom, and is never in a zone.
import { describe, expect, it } from 'vitest'
import type { Furniture, FurnitureKind, HouseDoc, Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { clashesOf } from './clashes'
import { newFurniture } from './furnitureKinds'

/** A 4 x 3 room with wall `h` across it on z = 1.5, its bottom 1.8 m up: the walker passes under it. */
function room(): HouseDoc {
  const doc = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0], h: [0, 1.5, 4, 1.5] })
  doc.walls.h.base = 1.8
  return doc
}

function put(doc: HouseDoc, id: string, kind: FurnitureKind, at: Vec2, change: Partial<Furniture> = {}): Furniture {
  const piece = { ...newFurniture(kind, at, 'ground'), id, ...change }
  doc.furniture[id] = piece
  return piece
}

describe('clashes under a hanging wall', () => {
  it('leaves a low piece under it clear', () => {
    const doc = room()
    put(doc, 'table', 'dining-chair', { x: 1, z: 1.5 }, { height: 0.9 })
    expect([...clashesOf(doc, 'ground').bodies]).toEqual([])
  })

  it('reds a piece whose top passes its bottom', () => {
    const doc = room()
    put(doc, 'tall', 'dining-chair', { x: 1, z: 1.5 }, { height: 2 })
    expect([...clashesOf(doc, 'ground').bodies]).toEqual(['tall'])
  })

  it('reds the same piece under the wall when it stands on the floor', () => {
    const doc = room()
    delete doc.walls.h.base
    put(doc, 'table', 'dining-chair', { x: 1, z: 1.5 }, { height: 0.9 })
    expect([...clashesOf(doc, 'ground').bodies]).toEqual(['table'])
  })

  it('is in no zone: a WC facing it is not red, nor is its zone dropped', () => {
    const doc = room()
    // Facing +z, 0.4 m from the wall's face: its front zone (0.61 m) reaches under the wall.
    put(doc, 'wc', 'wc', { x: 1, z: 1.5 - 0.075 - 0.4 - 0.35 })
    const found = clashesOf(doc, 'ground')
    expect(found.bodies.size).toBe(0)
    expect(found.zones.size).toBe(0)
    expect(found.dropped.get('wc') ?? new Set()).not.toContain('front')
    // The same WC before a wall on the floor: its front zone meets the wall.
    const floor = structuredClone(doc)
    delete floor.walls.h.base
    expect(clashesOf(floor, 'ground').zones.get('wc')).toContain('front')
  })
})
