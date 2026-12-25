// Where the walker counts as indoors (v54): in a room with something over it, on the level they stand on.
import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { flatRoof, p } from '../../features/shapes/knife/testFloors'
import { docWith } from '../../features/walls/testDocs'
import { isIndoors } from './indoors'

/** a room of 6 x 6 m round the origin */
const walls = () => docWith({ n: [-3, -3, 3, -3], e: [3, -3, 3, 3], s: [3, 3, -3, 3], w: [-3, 3, -3, -3] })
const over = (doc: HouseDoc, x0: number, x1: number, levelId = 'ground'): HouseDoc => {
  doc.roofs.r = flatRoof('r', [p(x0, -3), p(x1, -3), p(x1, 3), p(x0, 3)], { levelId })
  return doc
}
const at = (x: number, y = 0) => ({ x, y, z: 0 })

describe('whether the walker is indoors', () => {
  it('is in a roofed room, not beside it', () => {
    const doc = over(walls(), -3, 3)
    expect(isIndoors(doc, at(0))).toBe(true)
    expect(isIndoors(doc, at(2.9))).toBe(true)
    expect(isIndoors(doc, at(3.1))).toBe(false)
    expect(isIndoors(doc, at(20))).toBe(false)
  })

  it('is not in a courtyard, nor under a roof that has no room', () => {
    expect(isIndoors(walls(), at(0))).toBe(false)
    expect(isIndoors(over(docWith({}), -3, 3), at(0))).toBe(false)
  })

  it('is asked again once the house has changed: the roof laid makes a courtyard a room', () => {
    const before = walls()
    expect(isIndoors(before, at(0))).toBe(false)
    expect(isIndoors(over({ ...before, roofs: {} }, -3, 3), at(0))).toBe(true)
  })

  it('is asked of the level stood on: on a flat roof over a room is outdoors, on a sunken floor in it is not', () => {
    const doc = over(walls(), -3, 3)
    const top = doc.levels[0].height
    expect(isIndoors(doc, at(0, top))).toBe(false)
    expect(isIndoors(doc, at(0, top + 0.2))).toBe(false)
    expect(isIndoors(doc, at(0, -0.6))).toBe(true)
  })

  it('is not under a room that hangs over the lawn, and is up in it', () => {
    const doc = over(walls(), -3, 3, 'up')
    doc.levels.push({ id: 'up', height: 3 })
    for (const wall of Object.values(doc.walls)) wall.levelId = 'up'
    expect(isIndoors(doc, at(0))).toBe(false)
    expect(isIndoors(doc, at(0, doc.levels[0].height))).toBe(true)
  })
})
