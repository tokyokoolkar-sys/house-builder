import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'

const at = (x: number, z: number): Vec2 => ({ x, z })
const messages = () => useUI.getState().toasts.map((t) => t.message)
const roofNow = () => useHouse.getState().doc.roofs.r

function load(patch: Partial<RoofShape>): void {
  const doc = emptyDoc()
  doc.roofs.r = {
    id: 'r', levelId: 'ground',
    nodes: [at(0, 0), at(4, 0), at(4, 4), at(0, 4)],
    bulges: [0, 0, 0, 0],
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
    ...patch,
  }
  useHouse.getState().load(doc)
}
const remove = (index: number) => useHouse.getState().deleteShapeNode('roof', 'r', index)

beforeEach(() => useUI.setState({ toasts: [], selection: null, hoveredNode: null }))

describe('deleting a point of a v15 roof (SPEC v15 rules 13, 14)', () => {
  it.each([
    ['shed', 'Shed roofs need exactly 4 points'],
    ['butterfly', 'Butterfly roofs need exactly 4 points'],
  ] as const)('is refused on a %s roof, as on a gable', (style, message) => {
    load({ style })
    expect(remove(0)).toBe(false)
    expect(roofNow().nodes).toHaveLength(4)
    expect(messages()).toContain(message)
  })

  it('is allowed on a hip roof, which takes any straight outline', () => {
    load({ style: 'hip', nodes: [at(0, 0), at(4, 0), at(4, 4), at(2, 5), at(0, 4)], bulges: [0, 0, 0, 0, 0], overhangs: [0.3, 0.3, 0.3, 0.3, 0.3] })
    expect(remove(3)).toBe(true)
    expect(roofNow().nodes).toHaveLength(4)
  })
})

describe('deleting a roof point', () => {
  it('leaves a roof of at least 3 points', () => {
    load({})
    expect(remove(0)).toBe(true)
    expect(roofNow().nodes).toHaveLength(3)
    expect(remove(0)).toBe(false)
    expect(roofNow().nodes).toHaveLength(3)
  })

  it("joins the two edges at the point into one that keeps the earlier edge's overhang", () => {
    load({ overhangs: [0.1, 0.2, 0.3, 0.4] })
    expect(remove(2)).toBe(true)
    expect(roofNow().overhangs).toEqual([0.1, 0.2, 0.4])
    load({ overhangs: [0.1, 0.2, 0.3, 0.4] })
    expect(remove(0)).toBe(true)
    // The edge that came before the first point is the last, and it is the one that stays.
    expect(roofNow().overhangs).toEqual([0.2, 0.3, 0.4])
  })

  it('refuses on 3 points even with curved edges: the joined edge would be straight', () => {
    load({ nodes: [at(0, 0), at(4, 0), at(2, 3)], bulges: [1, 1, 1] })
    expect(remove(1)).toBe(false)
  })

  it('refuses on a 2-point round roof', () => {
    load({ nodes: [at(-2, 0), at(2, 0)], bulges: [2, 2] })
    expect(remove(0)).toBe(false)
    expect(roofNow().nodes).toHaveLength(2)
  })

  it('refuses any point of a cone', () => {
    const half = 2 * (1 - Math.cos(Math.PI / 4))
    load({
      style: 'cone',
      nodes: [at(2, 0), at(0, 2), at(-2, 0), at(0, -2)],
      bulges: [-half, -half, -half, -half],
    })
    expect(remove(0)).toBe(false)
    expect(roofNow().nodes).toHaveLength(4)
    expect(messages()).toContain("A cone roof can't lose a point")
  })

  it('accepts points on one line when a curve gives the roof its area', () => {
    // After removing (0, 4) the corners (-2, 0), (2, 0), (0, 0) are collinear.
    load({
      nodes: [at(-2, 0), at(2, 0), at(0, 0), at(-1, 1)],
      bulges: [2, 0, 0, 0],
    })
    expect(remove(3)).toBe(true)
    expect(roofNow()).toMatchObject({
      nodes: [at(-2, 0), at(2, 0), at(0, 0)],
      bulges: [2, 0, 0],
    })
  })

  it('refuses when the new straight edge would cross a curve', () => {
    // The first edge bows 1.5 m inward, past the line z = 1 that would remain without (2, 3).
    load({
      nodes: [at(0, 0), at(4, 0), at(4, 1), at(2, 3), at(0, 1)],
      bulges: [-1.5, 0, 0, 0, 0],
    })
    expect(remove(3)).toBe(false)
    expect(roofNow().nodes).toHaveLength(5)
    expect(messages()).toContain('Removing that point would make the shape cross itself')
  })
})
