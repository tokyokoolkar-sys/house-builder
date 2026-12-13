import { describe, expect, it } from 'vitest'
import type { HouseDoc, Wall } from '../../core/types'
import { roomsFor } from '../walls/useRooms'
import { docWith, type Ends } from '../walls/testDocs'
import { areaText, roomArea } from './roomArea'

/** Walls 0.2 m thick, centred, unless a wall is given its own. */
function house(walls: Record<string, Ends>, own: Record<string, Partial<Wall>> = {}): HouseDoc {
  const doc = docWith(walls)
  for (const wall of Object.values(doc.walls)) Object.assign(wall, { thickness: 0.2 }, own[wall.id])
  return doc
}

/** The area of the only room the walls close. */
function areaOf(doc: HouseDoc): number {
  const rooms = roomsFor(doc, 'ground')
  expect(rooms).toHaveLength(1)
  return roomArea(rooms[0], rooms[0].wallIds.map((id) => doc.walls[id]))
}

const RECTANGLE: Record<string, Ends> = { n: [0, 0, 5, 0], e: [5, 0, 5, 4], s: [5, 4, 0, 4], w: [0, 4, 0, 0] }

describe('roomArea (SPEC v22 N2)', () => {
  it('is the floor inside the faces: a 5 x 4 m room of 0.2 m walls has 4.8 x 3.8 = 18.24 m²', () => {
    expect(areaOf(house(RECTANGLE))).toBeCloseTo(18.24, 9)
  })

  it('does not depend on which way the walls were drawn', () => {
    const reversed = house({ n: [5, 0, 0, 0], e: [5, 4, 5, 0], s: [0, 4, 5, 4], w: [0, 0, 0, 4] })
    expect(areaOf(reversed)).toBeCloseTo(18.24, 9)
  })

  it('an L-shape: the 5.8 m square inside the faces less its 3 m missing corner, 33.64 - 9 = 24.64 m²', () => {
    const doc = house({ a: [0, 0, 6, 0], b: [6, 0, 6, 3], c: [6, 3, 3, 3], d: [3, 3, 3, 6], e: [3, 6, 0, 6], f: [0, 6, 0, 0] })
    expect(areaOf(doc)).toBeCloseTo(24.64, 9)
  })

  it('walls of two thicknesses: a 0.4 m west wall takes 0.1 m more off the width, 4.7 x 3.8 = 17.86 m²', () => {
    expect(areaOf(house(RECTANGLE, { w: { thickness: 0.4 } }))).toBeCloseTo(17.86, 9)
  })

  it('two walls of two thicknesses in one line keep the step between their faces', () => {
    // The south side in two halves: x 2.5..5 is 0.4 thick, so its 2.4 m of inner face stands 0.1 m further in.
    const doc = house({ ...RECTANGLE, s: [5, 4, 2.5, 4], s2: [2.5, 4, 0, 4] }, { s: { thickness: 0.4 } })
    expect(areaOf(doc)).toBeCloseTo(18.24 - 2.4 * 0.1, 9)
  })

  it('a wall set off its line: the west wall moved out by 0.1 m has its inner face on the line, 4.9 x 3.8 = 18.62 m²', () => {
    // w runs (0, 4) → (0, 0); its left is -x, outside, and offset moves the body to the left.
    expect(areaOf(house(RECTANGLE, { w: { offset: 0.1 } }))).toBeCloseTo(18.62, 9)
  })

  it('a curved wall: its inner face is the arc 0.1 m inside its line, to the sampling of the curve', () => {
    // n bows 1 m out of the room (to -z, the chord's left): its circle has radius 25 / 8 + 1 / 2 about (2.5, 2.625).
    const doc = house(RECTANGLE, { n: { bulge: 1 } })
    const radius = 25 / 8 + 0.5 - 0.1
    const face = (x: number) => 2.625 - Math.sqrt(radius * radius - (x - 2.5) ** 2)
    // Between the side walls' faces (x 0.1..4.9), from the arc's face down to the south wall's (z 3.9).
    const steps = 4800
    let expected = 0
    for (let i = 0; i < steps; i++) expected += (3.9 - face(0.1 + (4.8 * (i + 0.5)) / steps)) * (4.8 / steps)
    expect(areaOf(doc)).toBeCloseTo(expected, 2)
    expect(areaOf(doc)).toBeGreaterThan(18.24)
  })

  it('is 0 when the walls are thicker than the room: a 0.5 m square of 0.6 m walls', () => {
    // The room finder leaves out a room this small, so the ring of a 5 m square is shrunk tenfold, walls with it.
    const doc = house({ n: [0, 0, 5, 0], e: [5, 0, 5, 5], s: [5, 5, 0, 5], w: [0, 5, 0, 0] })
    const [big] = roomsFor(doc, 'ground')
    const tenth = (p: { x: number; z: number }) => ({ x: p.x / 10, z: p.z / 10 })
    const polygon = big.polygon.map(tenth)
    const walls = big.wallIds.map((id) => ({ ...doc.walls[id], a: tenth(doc.walls[id].a), b: tenth(doc.walls[id].b), thickness: 0.6 }))
    expect(roomArea({ polygon }, walls)).toBe(0)
    // With 0.2 m walls the same small room still has its 0.3 x 0.3 floor.
    expect(roomArea({ polygon }, walls.map((wall) => ({ ...wall, thickness: 0.2 })))).toBeCloseTo(0.09, 9)
  })

  it('is written to one decimal, in square metres', () => {
    expect(areaText(18.24)).toBe('18.2 m²')
    expect(areaText(24.65)).toBe('24.7 m²')
    expect(areaText(0)).toBe('0.0 m²')
  })
})
