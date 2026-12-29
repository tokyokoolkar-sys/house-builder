import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH, resolveColor } from '../../core/finishes'
import { extractGroup } from '../../core/group'
import { newFurniture } from '../furniture/furnitureKinds'
import { newShape } from '../shapes/shapeRules'
import { addOpening, docWith } from '../walls/testDocs'
import { boxOf, clipOutlines, hull, openingOutlines } from './partPlan'

describe('a saved part from above (SPEC v57 rule 8)', () => {
  it('the lower storey first, what stands on a floor over it, and a roof seen through', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    const [{ id: ground }] = doc.levels
    doc.levels.push({ ...doc.levels[0], id: 'up' })
    addOpening(doc, 'd', 'w', 2)
    const nodes = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }]
    doc.columns.c = { id: 'c', levelId: 'up', at: { x: 1, z: 1 }, section: 'round', width: 0.4, height: 3, finish: DEFAULT_FINISH.steel() }
    doc.floors.f = { id: 'f', levelId: ground, nodes, finish: { kind: 'oak', color: 'sand' }, height: 0, sideFinish: DEFAULT_FINISH.wall() }
    doc.roofs.r = { id: 'r', levelId: 'up', nodes, bulges: [0, 0, 0, 0], style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhangs: [0, 0, 0, 0], baseOffset: 0, slabThickness: 0.2, slopes: { kind: 'shingle', color: 'teal' }, ends: DEFAULT_FINISH.wall() }
    const { clip } = extractGroup(doc, (['column', 'roof', 'floor', 'wall'] as const).map((kind) => ({ kind, id: kind[0] })))
    const outlines = clipOutlines(clip)
    expect(outlines.map(({ fill }) => fill)).toEqual([resolveColor('sand'), resolveColor(doc.walls.w.finish.left.color), resolveColor(doc.openings.d.leaf.color), resolveColor(doc.columns.c.finish.color), resolveColor('teal')])
    expect(outlines.map(({ through }) => through ?? false)).toEqual([false, false, false, false, true])
    // The door lies in its wall, as wide as it is.
    const xs = outlines[2].points.map(({ x }) => x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(doc.openings.d.width)
  })

  it('the hole of a bent wall lies on the bend, here half a circle round (2, 0)', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.bulge = 2
    addOpening(doc, 'd', 'w', 2)
    const [wall, hole] = clipOutlines(extractGroup(doc, [{ kind: 'wall', id: 'w' }]).clip)
    const far = ({ x, z }: { x: number; z: number }) => Math.hypot(x - 2, z)
    for (const { points } of [wall, hole]) for (const p of points) expect(Math.abs(far(p) - 2)).toBeLessThan(0.2)
  })

  it('pieces, plants and shapes have theirs, however a shape is tilted', () => {
    const doc = emptyDoc()
    const [{ id }] = doc.levels
    doc.furniture = { t: newFurniture('desk', { x: 0, z: 0 }, id, 0, 't'), p: newFurniture('tree', { x: 3, z: 0 }, id, 0, 'p') }
    doc.shapes.s = { ...newShape('s', id, 'box', 'solid', { x: 6, z: 0 }), rotation: { yaw: 0.3, pitch: 0.4, roll: 0.3 } }
    const { clip } = extractGroup(doc, [{ kind: 'furniture', id: 't' }, { kind: 'furniture', id: 'p' }, { kind: 'shape', id: 's' }])
    expect(clipOutlines(clip).map(({ points }) => points.length)).toEqual([4, 17, 6])
  })

  it('a door alone shows its swing, a window none', () => {
    const leaf = DEFAULT_FINISH.leaf()
    const swings = (fill: 'door' | 'doubleDoor' | 'glass') => openingOutlines({ width: 1, fill, leaf }).filter(({ open }) => open).length
    expect([swings('door'), swings('doubleDoor'), swings('glass')]).toEqual([1, 2, 0])
  })

  it('the box holds all of it, with room for the lines; none for nothing', () => {
    const [x, z, width, depth] = boxOf([{ points: [{ x: 1, z: 2 }, { x: 5, z: 3 }], fill: '#000000' }])!
    expect([x < 1, z < 2, x + width > 5, z + depth > 3]).toEqual([true, true, true, true])
    expect(boxOf([])).toBeNull()
  })

  it('hull: the outer points alone', () => {
    const square = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }]
    expect(hull([...square, { x: 0.5, z: 0.5 }, { x: 0.5, z: 0 }])).toHaveLength(4)
  })
})
