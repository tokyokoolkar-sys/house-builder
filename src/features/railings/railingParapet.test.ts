// v20 (SPEC v20 rule 1): on a flat roof a parapet stands on the slab's drawn edge, the overhang's, not the wall line.
import { describe, expect, it } from 'vitest'
import { SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { parapetsOf } from '../../core/parapets'
import { freeEdgeRailings } from './railingPlace'

const at = (x: number, z: number): Vec2 => ({ x, z })

/** The cottage with its porch roof's overhangs set. */
function cottage(overhangs: (n: number) => number[]): { doc: HouseDoc; roof: RoofShape } {
  const doc = referenceHouses().cottage
  const flat = Object.values(doc.roofs).find((r) => r.style === 'flat')!
  const roof = { ...flat, overhangs: overhangs(flat.nodes.length) }
  return { doc: { ...doc, roofs: { ...doc.roofs, [roof.id]: roof } }, roof }
}

const parapets = (doc: HouseDoc, roof: RoofShape) => freeEdgeRailings(doc, { kind: 'roof', id: roof.id }, () => 'new')

function expectNodes(nodes: readonly Vec2[], expected: readonly Vec2[]) {
  expect(nodes).toHaveLength(expected.length)
  nodes.forEach((p, i) => {
    expect(p.x).toBeCloseTo(expected[i].x, 9)
    expect(p.z).toBeCloseTo(expected[i].z, 9)
  })
}

function flatRoof(id: string, nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape {
  return {
    id,
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0),
    baseOffset: 0,
    slabThickness: SLAB_THICKNESS,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
    ...patch,
  }
}

describe('a parapet stands on the slab edge (SPEC v20 rule 1)', () => {
  it('with the Roof tool\'s 0.3 overhang the run goes along the overhang\'s edge, 0.3 out from each corner, at the roof top', () => {
    const { doc, roof } = cottage((n) => Array(n).fill(0.3))
    const made = parapets(doc, roof)
    expect(made).toHaveLength(1)
    expect(made[0].kind).toBe('solid')
    expect(made[0].base).toBe(3.2)
    // The porch's corners are (0.1, 3.075) .. (-3.1, 5.1); the back edge runs along the house, under its upper walls.
    expectNodes(made[0].nodes, [at(0.4, 2.775), at(0.4, 5.4), at(-3.4, 5.4), at(-3.4, 2.775)])
  })

  it('with no overhang it is the run it was: the roof\'s own nodes, base 3.2', () => {
    const { doc, roof } = cottage((n) => Array(n).fill(0))
    const made = parapets(doc, roof)
    expect(made).toHaveLength(1)
    expect(made[0].base).toBe(3.2)
    expect(made[0].nodes).toEqual([at(0.1, 3.075), at(0.1, 5.1), at(-3.1, 5.1), at(-3.1, 3.075)])
  })

  it('an overhang on one edge only moves that edge alone', () => {
    const { doc, roof } = cottage(() => [0, 0, 0.3, 0])
    const made = parapets(doc, roof)
    expect(made).toHaveLength(1)
    expect(made[0].base).toBe(3.2)
    expectNodes(made[0].nodes, [at(0.1, 3.075), at(0.1, 5.4), at(-3.1, 5.4), at(-3.1, 3.075)])
  })

  it('an edge over a lower roof that drops less than 0.6 m gets no run', () => {
    // Top 3.2 on the left; the right one sits 0.3 lower and reaches past the left one's 0.3 overhang.
    const high = flatRoof('high', [at(0, 0), at(4, 0), at(4, 4), at(0, 4)], { overhangs: [0.3, 0.3, 0.3, 0.3] })
    const low = flatRoof('low', [at(4, 0), at(8, 0), at(8, 4), at(4, 4)], { baseOffset: -0.3 })
    const doc: HouseDoc = { ...emptyDoc(), roofs: { high, low } }
    const made = parapets(doc, high)
    expect(made).toHaveLength(1)
    // Three sides: the east edge, x = 4.3 over the low roof, is left out.
    expectNodes(made[0].nodes, [at(4.3, 4.3), at(-0.3, 4.3), at(-0.3, -0.3), at(4.3, -0.3)])
    // With the low roof gone, the east edge drops to the ground too.
    const alone = parapets({ ...doc, roofs: { high } }, high)
    expect(alone).toHaveLength(1)
    expect(alone[0].nodes).toHaveLength(5)
  })

  it.each([
    ['v15', [[at(8, 4), at(8, 8), at(4, 8)]]],
    ['v19', [[at(-4, 10), at(4, 10), at(4, 18), at(-4, 18), at(-4, 10)]]],
  ])('the %s house\'s parapets (no overhang) come out as they are stored', (name, expected) => {
    const doc = referenceHouses()[name]
    const roof = Object.values(doc.roofs).find((r) => r.style === 'flat')!
    const stored = Object.values(doc.railings).filter((r) => r.kind === 'solid' && r.levelId === roof.levelId)
    // As they were before v20 (read off main at 7d2783f), and as freeEdgeRailings gives them on the house without them.
    expect(stored.map((r) => r.nodes)).toEqual(expected)
    expect(stored.map((r) => r.base)).toEqual(expected.map(() => 3.2))
    const others = Object.fromEntries(Object.entries(doc.railings).filter(([, r]) => !stored.includes(r)))
    const made = freeEdgeRailings({ ...doc, railings: others }, { kind: 'roof', id: roof.id }, () => 'new')
    expect(made.map(({ nodes, base, kind, height }) => ({ nodes, base, kind, height }))).toEqual(stored.map(({ nodes, base, kind, height }) => ({ nodes, base, kind, height })))
  })
})

describe('a roof on thick walls finds its free edges (SPEC v20 rule 3)', () => {
  /** The house with every wall this thick and its flat roofs' overhangs set; the parapets it holds are taken off. */
  function thick(name: string, thickness: number | undefined, overhang: number): { doc: HouseDoc; roofs: RoofShape[] } {
    const doc = structuredClone(referenceHouses()[name])
    if (thickness !== undefined) for (const wall of Object.values(doc.walls)) wall.thickness = thickness
    const roofs = Object.values(doc.roofs).filter((r) => r.style === 'flat')
    for (const roof of roofs) roof.overhangs = roof.overhangs.map(() => overhang)
    for (const roof of roofs) for (const id of parapetsOf(doc, roof)) delete doc.railings[id]
    return { doc, roofs }
  }
  const nodeCounts = ({ doc, roofs }: { doc: HouseDoc; roofs: RoofShape[] }) => roofs.map((roof) => parapets(doc, roof).map((r) => r.nodes.length))

  const houses = ['glass-box', 'split-level', 'split-house', 'v16', 'v18', 'v19']
  for (const name of houses) {
    for (const overhang of [0, 0.3]) {
      it.each([0.15, 0.2, 0.25, 0.3])(`the ${name} house, overhang ${overhang}, walls %s m: one run on each flat roof, as with the default walls`, (thickness) => {
        const usual = nodeCounts(thick(name, undefined, overhang))
        expect(usual.every((runs) => runs.length === 1)).toBe(true)
        expect(nodeCounts(thick(name, thickness, overhang))).toEqual(usual)
      })
    }
  }

  it('the runs stay on the drawn edge: the rim only moves where the drop is read', () => {
    const usual = thick('glass-box', undefined, 0.3)
    const walled = thick('glass-box', 0.3, 0.3)
    expect(parapets(walled.doc, walled.roofs[0]).map((r) => r.nodes)).toEqual(parapets(usual.doc, usual.roofs[0]).map((r) => r.nodes))
  })

  it('an edge over a lower roof that drops less than 0.6 m still gets no run on 0.3 m walls', () => {
    const high = flatRoof('high', [at(0, 0), at(4, 0), at(4, 4), at(0, 4)], { overhangs: [0.3, 0.3, 0.3, 0.3] })
    const low = flatRoof('low', [at(4, 0), at(8, 0), at(8, 4), at(4, 4)], { baseOffset: -0.3 })
    const template = Object.values(referenceHouses().cottage.walls)[0]
    const corners = high.nodes
    const walls = Object.fromEntries(
      corners.map((a, i) => [`w${i}`, { ...structuredClone(template), id: `w${i}`, levelId: 'ground', a, b: corners[(i + 1) % 4], bulge: 0, thickness: 0.3, offset: undefined, heightTo: undefined, height: undefined }]),
    )
    const doc: HouseDoc = { ...emptyDoc(), walls, roofs: { high, low } }
    const made = parapets(doc, high)
    expect(made).toHaveLength(1)
    expectNodes(made[0].nodes, [at(4.3, 4.3), at(-0.3, 4.3), at(-0.3, -0.3), at(4.3, -0.3)])
  })
})
