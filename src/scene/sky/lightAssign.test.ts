// v21: which fixtures the pool lights (SPEC v21 L6): nearest first, with hysteresis, in stable slots.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { Furniture, FurnitureKind, HouseDoc } from '../../core/types'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { assignLights, shownFixtures, type Fixture } from './lightAssign'

const at = (id: string, x: number): Fixture => ({ id, levelId: 'ground', candela: 9, reach: 6, position: { x, y: 2.9, z: 0 } })
const ORIGIN = { x: 0, y: 2.9, z: 0 }

describe('assignLights', () => {
  it('lights nothing with no fixtures', () => {
    expect(assignLights([], ORIGIN, [], 8)).toEqual([null, null, null, null, null, null, null, null])
  })

  it('lights every fixture when there are fewer than slots, nearest in the lowest slot', () => {
    expect(assignLights([at('far', 5), at('near', 1), at('mid', 3)], ORIGIN, [], 4)).toEqual(['near', 'mid', 'far', null])
  })

  it('lights the nearest ones when there are more than slots', () => {
    const fixtures = [6, 1, 5, 2, 4, 3].map((x) => at('f' + x, x))
    expect(assignLights(fixtures, ORIGIN, [], 3)).toEqual(['f1', 'f2', 'f3'])
  })

  it('keeps a lit fixture against one only 0.5 m nearer, and gives way to one 1.5 m nearer', () => {
    const before = assignLights([at('a', 2)], ORIGIN, [], 1)
    expect(before).toEqual(['a'])
    expect(assignLights([at('a', 2), at('b', 1.5)], ORIGIN, before, 1)).toEqual(['a'])
    expect(assignLights([at('a', 2), at('b', 0.5)], ORIGIN, before, 1)).toEqual(['b'])
    // Exactly a metre nearer is enough.
    expect(assignLights([at('a', 2), at('b', 1)], ORIGIN, before, 1)).toEqual(['b'])
  })

  it('keeps each lit fixture in its slot; a newcomer takes the slot that was let go', () => {
    const first = assignLights([at('a', 1), at('b', 2), at('c', 3)], ORIGIN, [], 3)
    expect(first).toEqual(['a', 'b', 'c'])
    // The focus moves: c is now nearest, b gone, d new; a and c keep their slots.
    const focus = { x: 3, y: 2.9, z: 0 }
    expect(assignLights([at('a', 1), at('c', 3), at('d', 4)], focus, first, 3)).toEqual(['a', 'd', 'c'])
  })

  it('takes a fixture that is gone out of its slot', () => {
    expect(assignLights([at('b', 2)], ORIGIN, ['a', 'b'], 2)).toEqual([null, 'b'])
  })

  it('never lights more than the pool, nor one fixture twice', () => {
    const fixtures = Array.from({ length: 20 }, (_, i) => at('f' + i, i))
    let slots = assignLights(fixtures, ORIGIN, [], 8)
    for (let x = 0; x < 20; x += 0.7) {
      slots = assignLights(fixtures, { x, y: 2.9, z: 0 }, slots, 8)
      const ids = slots.filter((id) => id !== null)
      expect(ids).toHaveLength(8)
      expect(new Set(ids).size).toBe(8)
    }
  })
})

function withLights(...kinds: FurnitureKind[]): HouseDoc {
  const doc = emptyDoc()
  kinds.forEach((kind, i) => {
    const piece: Furniture = { ...newFurniture(kind, { x: i, z: 0 }, 'ground'), id: kind }
    doc.furniture[piece.id] = piece
  })
  return doc
}

describe('shownFixtures', () => {
  it('lists the light kinds only, with their lights inside their lit parts', () => {
    const doc = withLights('ceiling-light', 'pendant', 'wall-light', 'floor-lamp', 'table-lamp', 'bed-double')
    const found = Object.fromEntries(shownFixtures(doc, 'ground').map((f) => [f.id, f.position]))
    expect(Object.keys(found).sort()).toEqual(['ceiling-light', 'floor-lamp', 'pendant', 'table-lamp', 'wall-light'])
    const height = doc.levels[0].height
    // just below the ceiling light's lens; in the pendant's shade, at the bottom of its drop
    expect(found['ceiling-light'].y).toBeCloseTo(height - 0.08 - 0.05, 9)
    expect(found.pendant.y).toBeGreaterThan(height - 0.6)
    expect(found.pendant.y).toBeLessThan(height - 0.6 + 0.22)
    // the wall light at its base, in front of its plate; the lamps in their shades, at their tops
    expect(found['wall-light'].y).toBeGreaterThan(1.8)
    expect(found['wall-light'].y).toBeLessThan(1.8 + 0.25)
    expect(found['wall-light'].z).toBeGreaterThan(0)
    expect(found['floor-lamp'].y).toBeGreaterThan(1.25)
    expect(found['floor-lamp'].y).toBeLessThan(1.6)
    expect(found['table-lamp'].y).toBeGreaterThan(0.75 + 0.28)
    expect(found['table-lamp'].y).toBeLessThan(0.75 + 0.5)
  })

  it('leaves out hidden fixtures and those on a level above the active one', () => {
    const doc = withLights('ceiling-light', 'pendant')
    doc.furniture.pendant.hidden = true
    expect(shownFixtures(doc, 'ground').map((f) => f.id)).toEqual(['ceiling-light'])
    doc.levels.push({ ...doc.levels[0], id: 'upper' })
    doc.furniture['ceiling-light'].levelId = 'upper'
    expect(shownFixtures(doc, 'ground')).toEqual([])
    const up = shownFixtures(doc, 'upper')
    expect(up.map((f) => f.id)).toEqual(['ceiling-light'])
    expect(up[0].position.y).toBeGreaterThan(doc.levels[0].height + doc.levels[1].height - 0.2)
  })
})
