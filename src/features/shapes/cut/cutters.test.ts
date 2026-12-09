import { Box3, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import type { HouseDoc } from '../../../core/types'
import { docWith } from '../../walls/testDocs'
import { newShape } from '../shapeRules'
import { cuttersFor, cuttersTouching } from './cutters'

function house(): HouseDoc {
  const doc = docWith({ w: [-3, 0, 3, 0] })
  doc.levels.push({ id: 'l1', height: 3 })
  doc.shapes.c = { ...newShape('c', 'ground', 'box', 'cut', { x: 0, z: 0 }), lift: 1 }
  doc.shapes.up = newShape('up', 'l1', 'sphere', 'cut', { x: 4, z: 4 })
  doc.shapes.s = newShape('s', 'ground', 'box', 'solid', { x: -4, z: 4 })
  return doc
}

describe('cuttersFor', () => {
  it('gives every cut shape of every level, and no solid', () => {
    expect(cuttersFor(house()).map((cutter) => cutter.id).sort()).toEqual(['c', 'up'])
    expect(cuttersFor(house(), 'l1').map((cutter) => cutter.id)).toEqual(['up'])
  })

  it('stands each solid where its shape stands in the house', () => {
    const [box] = cuttersFor(house(), 'ground')
    expect(box.box.min.toArray()).toEqual([-0.5, 1, -0.5])
    expect(box.box.max.toArray()).toEqual([0.5, 2, 0.5])
    // Level 1 stands on the ground's 3 m walls and their 0.2 m slab.
    const [ball] = cuttersFor(house(), 'l1')
    expect(ball.box.min.y).toBeCloseTo(3.2, 5)
  })

  it('is the same list for the same doc, and the same solids for a copy of it (as every commit makes)', () => {
    const doc = house()
    expect(cuttersFor(doc)).toBe(cuttersFor(doc))
    const copy = structuredClone(doc)
    copy.walls.w.finish.left = { kind: 'brick', color: 'clay' }
    const [before, after] = [cuttersFor(doc), cuttersFor(copy)]
    expect(after).not.toBe(before)
    expect(after.map((cutter) => cutter.geometry)).toEqual(before.map((cutter) => cutter.geometry))
    after.forEach((cutter, i) => expect(cutter).toBe(before[i]))
  })

  it('makes a new solid for a shape that moved, and for one whose level moved under it', () => {
    const doc = house()
    const [c, up] = cuttersFor(doc)
    const moved = structuredClone(doc)
    moved.shapes.c.at = { x: 1, z: 0 }
    moved.levels[0].height = 3.5
    const [c2, up2] = cuttersFor(moved)
    expect(c2).not.toBe(c)
    expect(c2.box.min.x).toBeCloseTo(0.5, 5)
    expect(up2).not.toBe(up)
    expect(up2.box.min.y).toBeCloseTo(3.7, 5)
  })

  it('follows the wall an attached shape sits on', () => {
    const doc = house()
    doc.shapes.c.attach = { wallId: 'w', offset: 1, side: 'left' }
    const [before] = cuttersFor(doc, 'ground')
    const moved = structuredClone(doc)
    moved.walls.w.a = { x: -3, z: 2 }
    moved.walls.w.b = { x: 3, z: 2 }
    const [after] = cuttersFor(moved, 'ground')
    expect(after).not.toBe(before)
    expect(after.box.getCenter(new Vector3()).toArray()).toEqual([expect.closeTo(-2, 5), expect.closeTo(1.5, 5), expect.closeTo(2, 5)])
  })

  it('has none for a house without cuts', () => {
    expect(cuttersFor(emptyDoc())).toEqual([])
  })
})

describe('cuttersTouching', () => {
  it('keeps the cutters whose bounds meet the box', () => {
    const cutters = cuttersFor(house())
    const wall = new Box3(new Vector3(-3, 0, -0.075), new Vector3(3, 3, 0.075))
    expect(cuttersTouching(cutters, wall).map((cutter) => cutter.id)).toEqual(['c'])
    expect(cuttersTouching(cutters, new Box3(new Vector3(8, 0, 8), new Vector3(9, 1, 9)))).toEqual([])
  })
})
