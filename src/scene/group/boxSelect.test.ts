import { describe, expect, it } from 'vitest'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { boxSelection, type Project } from './boxSelect'

/** Looking straight down: 10 px a metre, height ignored. */
const down: Project = ({ x, z }) => ({ x: x * 10, y: z * 10 })
const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom })
const kinds = (found: { kind: string; id: string }[]) => found.map((s) => `${s.kind}:${s.id}`).sort()

const finish = { kind: 'plaster', color: 'chalk' } as never

function house() {
  const doc = addOpening(docWith({ in: [1, 1, 3, 1], half: [3, 3, 9, 3] }), 'door', 'in', 1)
  doc.levels.push({ id: 'up', height: 3 })
  doc.walls.above = { ...doc.walls.in, id: 'above', levelId: 'up' }
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: [{ x: 1, z: 1 }, { x: 4, z: 1 }, { x: 4, z: 4 }] } as never
  doc.voids.v = { id: 'v', levelId: 'ground', nodes: [{ x: 2, z: 2 }, { x: 3, z: 2 }, { x: 3, z: 3 }] } as never
  doc.roofs.r = { id: 'r', levelId: 'ground', baseOffset: 0, nodes: [{ x: 1, z: 1 }, { x: 6, z: 1 }, { x: 6, z: 4 }] } as never
  doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 4.95, z: 2 }, section: 'square', width: 0.2 } as never
  // climbs +x from (1, 4): 4.48 m long, so its head is past x = 5
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 1, z: 4 }, dir: 0, width: 0.8 } as never
  doc.rooms.m = { id: 'm', levelId: 'ground', at: { x: 2, z: 2 }, floor: finish, ceiling: finish }
  return doc
}

describe('boxSelection', () => {
  it('takes what lies wholly inside, on the active level only, and never an opening', () => {
    expect(kinds(boxSelection(house(), 'ground', rect(0, 0, 50, 50), down))).toEqual(['floor:f', 'room:m', 'void:v', 'wall:in'])
    expect(kinds(boxSelection(house(), 'up', rect(0, 0, 50, 50), down))).toEqual(['wall:above'])
  })

  it('judges columns and stairs by their footprint corners', () => {
    // The column's centre is inside x = 5 but its face at 5.05 is not.
    expect(kinds(boxSelection(house(), 'ground', rect(0, 0, 50, 50), down))).not.toContain('column:c')
    const wide = kinds(boxSelection(house(), 'ground', rect(0, 0, 100, 100), down))
    expect(wide).toContain('column:c')
    expect(wide).toContain('stair:s')
    expect(kinds(boxSelection(house(), 'ground', rect(0, 0, 52, 100), down))).not.toContain('stair:s')
  })

  it('gives a room finish as a room selection', () => {
    const [room] = boxSelection(house(), 'ground', rect(0, 0, 50, 50), down).filter((s) => s.kind === 'room')
    expect(room).toEqual({ kind: 'room', id: 'm', levelId: 'ground', at: { x: 2, z: 2 } })
  })

  it('looks for a roof where it is drawn, at the top of its level', () => {
    const heights: number[] = []
    boxSelection(house(), 'ground', rect(0, 0, 100, 100), (p) => {
      heights.push(p.y)
      return down(p)
    })
    expect(new Set(heights)).toEqual(new Set([0, 3]))
  })

  it('finds nothing in an empty corner', () => {
    expect(boxSelection(house(), 'ground', rect(200, 200, 210, 210), down)).toEqual([])
  })
})
