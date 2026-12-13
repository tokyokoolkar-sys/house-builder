// v26 item 3: a pendant hangs from its level's ceiling, and its drawn drop never takes its bottom under 0.3 m above the floor.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { Furniture, HouseDoc } from '../../core/types'
import { furnitureGeometry } from './furnitureGeometry'
import { newFurniture } from './furnitureKinds'
import { drawnHeight, furnitureLift, pendantDrop } from './furniturePose'
import { litCentre } from './geometry/kinds'

/** A house whose ground level is `levelHeight` high, with one pendant stored at `stored` metres. */
function houseWith(levelHeight: number, stored: number): { doc: HouseDoc; piece: Furniture } {
  const doc = emptyDoc()
  doc.levels = doc.levels.map((level) => ({ ...level, height: levelHeight }))
  const piece = { ...newFurniture('pendant', { x: 0, z: 0 }, 'ground'), id: 'p', height: stored }
  doc.furniture.p = piece
  return { doc, piece }
}

describe('a pendant on a level too short for it (v26 item 3)', () => {
  it('draws a 3 m pendant on a 2.4 m level 2.1 m long, its bottom 0.3 m above the floor', () => {
    const { doc, piece } = houseWith(2.4, 3)
    expect(pendantDrop(3, 2.4)).toBeCloseTo(2.1, 9)
    expect(drawnHeight(doc, piece)).toBeCloseTo(2.1, 9)
    expect(furnitureLift(doc, piece)).toBeCloseTo(0.3, 9)
    const geometry = furnitureGeometry({ kind: 'pendant', width: piece.width, depth: piece.depth, height: drawnHeight(doc, piece) })
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.min.y).toBeCloseTo(0, 6)
    expect(geometry.boundingBox!.max.y).toBeCloseTo(2.1, 6)
  })

  it('puts its light at the bottom of the drawn drop', () => {
    const { doc, piece } = houseWith(2.4, 3)
    const centre = litCentre({ kind: 'pendant', depth: piece.depth, height: drawnHeight(doc, piece) })!
    expect(centre.y).toBeCloseTo(Math.min(0.22, 2.1 * 0.6) / 2, 9)
    expect(furnitureLift(doc, piece) + centre.y).toBeLessThan(0.5)
  })

  it('keeps the stored height, which the card shows', () => {
    const { doc, piece } = houseWith(2.4, 3)
    expect(doc.furniture.p.height).toBe(3)
    expect(piece.height).toBe(3)
  })

  it('leaves a pendant that already fits exactly as it was', () => {
    const { doc, piece } = houseWith(2.4, 0.6)
    expect(drawnHeight(doc, piece)).toBe(0.6)
    expect(furnitureLift(doc, piece)).toBeCloseTo(1.8, 9)
  })

  it('never draws a drop shorter than 0.1 m', () => {
    expect(pendantDrop(3, 0.2)).toBe(0.1)
    expect(pendantDrop(0.05, 2.4)).toBe(0.1)
  })
})
