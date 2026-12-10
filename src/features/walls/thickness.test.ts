import { describe, expect, it, beforeEach } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { wallSides } from '../../core/wallFaces'
import { insertWalls } from './graph'
import { at, docWith } from './testDocs'
import { drawnFields, drawOffset, outsideSide, setWallThickness, withThickness } from './thickness'

/** A 4 m square room of walls, each drawn counter-clockwise, so the left of every wall is outside it. */
const box = () => docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })

/** The fields of a wall with `fields` set on it, as the sides read them. */
const sidesWith = (fields: { thickness?: number; offset?: number }) =>
  wallSides({ thickness: fields.thickness, offset: fields.offset })

describe('outsideSide', () => {
  it('finds the side with no room: the left of each wall of a counter-clockwise box', () => {
    const doc = box()
    for (const id of ['n', 'e', 's', 'w']) expect(outsideSide(doc, doc.walls[id])).toBe('left')
  })

  it('gives no side for a partition, which has rooms on both sides', () => {
    const doc = box()
    doc.walls.p = docWith({ p: [0, -2, 0, 2] }).walls.p
    expect(outsideSide(doc, doc.walls.p)).toBeNull()
  })

  it('gives no side for a lone wall, which has no room at all', () => {
    expect(outsideSide(docWith({ lone: [0, 0, 4, 0] }), docWith({ lone: [0, 0, 4, 0] }).walls.lone)).toBeNull()
  })
})

describe('withThickness', () => {
  it('keeps the outside face where it is and grows the wall inwards', () => {
    const doc = box()
    // The west wall's outside is its left face, 7.5 cm from its line.
    expect(wallSides(doc.walls.w).left).toBeCloseTo(0.075)
    for (const thickness of [0.3, 0.1]) {
      const fields = withThickness(doc, doc.walls.w, thickness)
      expect(sidesWith(fields).left).toBeCloseTo(0.075)
      expect(sidesWith(fields).left + sidesWith(fields).right).toBeCloseTo(thickness)
    }
  })

  it('clamps to 5 to 60 cm and rounds to the millimetre', () => {
    const doc = box()
    expect(withThickness(doc, doc.walls.w, 0.01).thickness).toBe(0.05)
    expect(withThickness(doc, doc.walls.w, 2).thickness).toBe(0.6)
    expect(withThickness(doc, doc.walls.w, 0.2034).thickness).toBe(0.203)
  })

  it('leaves both fields out when set back to 15 cm centred', () => {
    const doc = box()
    doc.walls.w = { ...doc.walls.w, thickness: 0.3, offset: -0.075 }
    expect(withThickness(doc, doc.walls.w, WALL_THICKNESS)).toEqual({ thickness: undefined, offset: undefined })
  })

  it('grows both ways, offset kept, with no room or rooms on both sides', () => {
    const lone = docWith({ lone: [0, 0, 4, 0] })
    expect(withThickness(lone, lone.walls.lone, 0.3)).toEqual({ thickness: 0.3, offset: undefined })
    const off = docWith({ lone: [0, 0, 4, 0] })
    off.walls.lone = { ...off.walls.lone, offset: 0.05 }
    expect(withThickness(off, off.walls.lone, 0.3)).toEqual({ thickness: 0.3, offset: 0.05 })
  })
})

describe('drawOffset and drawnFields', () => {
  it('puts the body centred, left or right of the line', () => {
    expect(drawOffset('centre', 0.2)).toBe(0)
    expect(drawOffset('left', 0.2)).toBe(0.1)
    expect(drawOffset('right', 0.2)).toBe(-0.1)
  })

  it('gives a 15 cm centred wall no fields, and other walls their thickness and body', () => {
    expect(drawnFields({ thickness: WALL_THICKNESS, drawOn: 'centre' })).toEqual({})
    expect(drawnFields({ thickness: 0.2, drawOn: 'left' })).toEqual({ thickness: 0.2, offset: 0.1 })
    expect(drawnFields({ thickness: 0.3, drawOn: 'right' })).toEqual({ thickness: 0.3, offset: -0.15 })
  })

  it('gives a drawn wall the fields the tool carries', () => {
    const result = insertWalls(emptyDoc(), [[at(0, 0), at(4, 0)]], GROUND_LEVEL_ID, drawnFields({ thickness: 0.2, drawOn: 'left' }))
    expect('doc' in result).toBe(true)
    if (!('doc' in result)) return
    const [wall] = Object.values(result.doc.walls)
    expect(wall.thickness).toBe(0.2)
    expect(wall.offset).toBe(0.1)
  })
})

describe('setWallThickness', () => {
  beforeEach(() => useHouse.getState().load(box()))

  it('makes one commit, and nothing when the thickness does not change', () => {
    expect(setWallThickness('w', 0.3)).toBe(true)
    expect(useHouse.getState().doc.walls.w.thickness).toBe(0.3)
    expect(useHouse.getState().doc.walls.w.offset).toBeCloseTo(-0.075)
    expect(setWallThickness('w', 0.3)).toBe(false)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Wall thickness'])
  })
})
