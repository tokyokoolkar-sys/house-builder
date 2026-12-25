// What counts as indoors (v54), for the walker and for Bounced light's probes: a room with something over it, up to that.
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { flatRoof, p } from '../../features/shapes/knife/testFloors'
import { docWith } from '../../features/walls/testDocs'
import { isIndoors, probesInRooms } from './indoors'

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
    // A roof that hangs between the walls is stood on under their tops.
    doc.roofs.r = { ...doc.roofs.r, baseOffset: -0.6 }
    const lowered = { ...doc }
    expect(isIndoors(lowered, at(0, top - 0.4))).toBe(false)
    expect(isIndoors(lowered, at(0))).toBe(true)
  })

  it('is not under a room that hangs over the lawn, and is up in it', () => {
    const doc = over(walls(), -3, 3, 'up')
    doc.levels.push({ id: 'up', height: 3 })
    for (const wall of Object.values(doc.walls)) wall.levelId = 'up'
    expect(isIndoors(doc, at(0))).toBe(false)
    expect(isIndoors(doc, at(0, doc.levels[0].height))).toBe(true)
  })
})

describe("which of the probes are indoors", () => {
  /** the probes of a column at x, z = 0, a metre apart from the ground up, as 1 and 0 */
  const column = (doc: HouseDoc, x: number) => {
    const counts: [number, number, number] = [13, 8, 3]
    const into = new Float32Array(400).fill(7)
    probesInRooms(doc, { origin: new Vector3(-6, 0, -1), spacing: new Vector3(1, 1, 1), counts }, into)
    // Every probe is told, and nothing past them is left from another layout.
    expect([...into].every((word) => word === 0 || word === 1)).toBe(true)
    return Array.from({ length: counts[1] }, (_, y) => into[x + 6 + counts[0] * (y + counts[1] * 1)]).join('')
  }

  it('are those of a roofed room, from its floor to the walls\' tops, and not those beside it, under its eaves or in a courtyard', () => {
    // three metres of wall, and a roof that goes on for a porch
    const doc = over(walls(), -3, 6)
    expect(doc.levels[0].height).toBe(3)
    expect(column(doc, 0)).toBe('11100000')
    expect(column(doc, 5)).toBe('00000000')
    expect(column(doc, -5)).toBe('00000000')
    expect(column(walls(), 0)).toBe('00000000')
  })

  it('go up under a pitched roof, and stop under a roof that hangs between the walls', () => {
    const doc = over(walls(), -3, 3)
    doc.roofs.r = { ...doc.roofs.r, style: 'gable', pitchDeg: 45 }
    expect(column(doc, 0)).toMatch(/^1111/)
    expect(column({ ...doc, roofs: { r: { ...doc.roofs.r, style: 'flat', baseOffset: -1 } } }, 0)).toBe('11000000')
  })

  it('are not those of a courtyard inside a room, nor those under a room that hangs over the lawn', () => {
    const doc = docWith({ n: [-5, -5, 5, -5], e: [5, -5, 5, 5], s: [5, 5, -5, 5], w: [-5, 5, -5, -5], cn: [-1, -1, 1, -1], ce: [1, -1, 1, 1], cs: [1, 1, -1, 1], cw: [-1, 1, -1, -1] })
    // a ring of four roofs round it
    const roof = (id: string, x0: number, z0: number, x1: number, z1: number) => (doc.roofs[id] = flatRoof(id, [p(x0, z0), p(x1, z0), p(x1, z1), p(x0, z1)]))
    roof('north', -5, -5, 5, -1)
    roof('south', -5, 1, 5, 5)
    roof('west', -5, -1, -1, 1)
    roof('east', 1, -1, 5, 1)
    expect(column(doc, 0)).toBe('00000000')
    expect(column(doc, 3)).toBe('11100000')

    const up = over(walls(), -3, 3, 'up')
    up.levels.push({ id: 'up', height: 3 })
    for (const wall of Object.values(up.walls)) wall.levelId = 'up'
    expect(column(up, 0)).toMatch(/^000[01]11/)
  })
})
