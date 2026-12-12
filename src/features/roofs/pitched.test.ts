// Shed, butterfly and hip roofs as built (SPEC v15 rules 13–16, 19).
import type { BufferGeometry } from 'three'
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { RoofShape, Vec2 } from '../../core/types'
import { BUTTERFLY_MESSAGE, closingError, HIP_CURVE_MESSAGE, SHED_MESSAGE } from './draft'
import { restyled, withHighEdge } from './edit'
import { fieldsFor, withField } from './fields'
import { drawnStyle, GABLE_ENDS, GABLE_SLOPES, roofGeometry, styleFits } from './roofGeometry'
import { roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rectangle = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]
const HALF = WALL_THICKNESS / 2

function roofOf(style: RoofShape['style'], patch: Partial<RoofShape> = {}): RoofShape {
  const nodes = patch.nodes ?? rectangle
  return {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style,
    pitchDeg: 30,
    pitchDegB: 30,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0.3),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...patch,
  }
}

/** The triangles of one material group, as corner triples. */
function trianglesOf(geometry: BufferGeometry, group: number): Vector3[][] {
  const position = geometry.getAttribute('position')
  const out: Vector3[][] = []
  for (const { start, count, materialIndex } of geometry.groups) {
    if (materialIndex !== group) continue
    for (let i = start; i < start + count; i += 3) {
      out.push([0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, i + k)))
    }
  }
  return out
}

const areaOf = (triangles: Vector3[][]) =>
  triangles.reduce((sum, [a, b, c]) => sum + b.clone().sub(a).cross(c.clone().sub(a)).length() / 2, 0)

const top = (roof: RoofShape, p: Vec2) => roofSurfaceAt(emptyDoc(), roof, p)!

describe('a shed roof (SPEC v15 rule 13)', () => {
  it('is lowest along the edge across from its high side and rises towards it at the pitch', () => {
    // Edge 2 runs along z = 3: the high side. Its underside meets the low wall's outer top line on the wall top.
    const roof = roofOf('shed', { highEdge: 2 })
    expect(drawnStyle(roof)).toBe('shed')
    expect(top(roof, at(2, -HALF)).under).toBeCloseTo(WALL_HEIGHT, 9)
    const rise = top(roof, at(2, 2.5)).top - top(roof, at(2, 0.5)).top
    expect(rise).toBeCloseTo(2 * Math.tan(Math.PI / 6), 9)
    // Edge 0 high: the other way round.
    const flipped = roofOf('shed', { highEdge: 0 })
    expect(top(flipped, at(2, 0.5)).top).toBeGreaterThan(top(flipped, at(2, 2.5)).top)
    // No highEdge is edge 0.
    expect(top(roofOf('shed'), at(2, 0.5))).toEqual(top(flipped, at(2, 0.5)))
  })

  it('fills its two side triangles and its high side with the ends, up to the slope', () => {
    const roof = roofOf('shed', { highEdge: 1 })
    const ends = trianglesOf(roofGeometry(roof), GABLE_ENDS)
    expect(ends.length).toBeGreaterThan(0)
    const high = Math.max(...ends.flat().map((p) => p.y))
    // The high side's outer face reaches the underside over the wall's outer face.
    expect(high).toBeCloseTo(top(roof, at(4 + HALF, 1.5)).under, 5)
    expect(Math.min(...ends.flat().map((p) => p.y))).toBeCloseTo(WALL_HEIGHT, 5)
  })

  it('needs a rectangle', () => {
    expect(closingError([...rectangle, at(-1, 1.5)], 'shed')).toBe(SHED_MESSAGE)
    expect(closingError(rectangle, 'shed')).toBeNull()
    expect(styleFits('shed', L, L.map(() => 0))).toBe(false)
  })

  it('keeps its high side on the card: edge 0 is left out', () => {
    const roof = roofOf('shed')
    expect(withHighEdge(roof, 3).highEdge).toBe(3)
    expect('highEdge' in withHighEdge({ ...roof, highEdge: 2 }, 0)).toBe(false)
    expect(fieldsFor('shed').map((field) => field.label)).toEqual(['Overhang', 'Above walls', 'Pitch'])
    expect(withField(roof, 'pitchDeg', 20, 0)).toMatchObject({ pitchDeg: 20, pitchDegB: 20 })
  })
})

describe('a butterfly roof (SPEC v15 rule 14)', () => {
  it('falls inward from its eaves to a valley on the centre line', () => {
    // The ridge axis runs along the first edge, x: the valley is z = 1.5.
    const roof = roofOf('butterfly', { pitchDeg: 20, pitchDegB: 35 })
    expect(drawnStyle(roof)).toBe('butterfly')
    expect(top(roof, at(2, 1.5)).under).toBeCloseTo(WALL_HEIGHT, 9)
    expect(top(roof, at(2, 0.2)).top).toBeGreaterThan(top(roof, at(2, 1.2)).top)
    expect(top(roof, at(2, 2.8)).top).toBeGreaterThan(top(roof, at(2, 1.8)).top)
    // Each side at its own pitch.
    expect(top(roof, at(2, 0.5)).under - top(roof, at(2, 1)).under).toBeCloseTo(0.5 * Math.tan((20 * Math.PI) / 180), 9)
    expect(top(roof, at(2, 2.5)).under - top(roof, at(2, 2)).under).toBeCloseTo(0.5 * Math.tan((35 * Math.PI) / 180), 9)
  })

  it('closes its ends with a V down to the valley, and fills over its eave walls', () => {
    const roof = roofOf('butterfly')
    const ends = trianglesOf(roofGeometry(roof), GABLE_ENDS)
    // On the end wall's outer face (x = -HALF) the V touches the wall top at the valley.
    const onEnd = ends.filter((triangle) => triangle.every((p) => Math.abs(p.x + HALF) < 1e-5))
    expect(onEnd.length).toBeGreaterThanOrEqual(2)
    const valley = onEnd.flat().filter((p) => Math.abs(p.z - 1.5) < 1e-5)
    expect(Math.max(...valley.map((p) => p.y))).toBeCloseTo(WALL_HEIGHT, 5)
  })

  it('needs a rectangle, and has two pitches', () => {
    expect(closingError(L, 'butterfly')).toBe(BUTTERFLY_MESSAGE)
    expect(fieldsFor('butterfly').map((field) => field.label)).toEqual(['Overhang', 'Above walls', 'Pitch A', 'Pitch B'])
    expect(withField(roofOf('butterfly'), 'pitchDeg', 20, 0)).toMatchObject({ pitchDeg: 20, pitchDegB: 30 })
  })
})

describe('a hip roof (SPEC v15 rule 15)', () => {
  it('rises from every eave at the pitch to the ridge', () => {
    const roof = roofOf('hip')
    expect(drawnStyle(roof)).toBe('hip')
    const tan = Math.tan(Math.PI / 6)
    // Over each wall's outer face its underside is on the wall top; 1 m further in it is tan(30°) higher.
    for (const [outside, inside] of [
      [at(2, -HALF), at(2, 1 - HALF)],
      [at(4 + HALF, 1.5), at(3 + HALF, 1.5)],
      [at(2, 3 + HALF), at(2, 2 + HALF)],
      [at(-HALF, 1.5), at(1 - HALF, 1.5)],
    ]) {
      expect(top(roof, outside).under).toBeCloseTo(WALL_HEIGHT, 9)
      expect(top(roof, inside).under - top(roof, outside).under).toBeCloseTo(tan, 9)
    }
    // The ridge runs along the middle, 1.5 m in from the long sides.
    expect(top(roof, at(2, 1.5)).under).toBeCloseTo(WALL_HEIGHT + (1.5 + HALF) * tan, 9)
  })

  it('has slopes only, no ends', () => {
    const geometry = roofGeometry(roofOf('hip', { nodes: L, overhangs: L.map(() => 0.3) }))
    expect(trianglesOf(geometry, GABLE_ENDS)).toEqual([])
    expect(trianglesOf(geometry, GABLE_SLOPES).length).toBeGreaterThan(0)
  })

  it('takes an L outline, and refuses a curved edge', () => {
    expect(styleFits('hip', L, L.map(() => 0))).toBe(true)
    expect(closingError(L, 'hip')).toBeNull()
    expect(closingError(rectangle, 'hip', [0.5, 0, 0, 0])).toBe(HIP_CURVE_MESSAGE)
    expect(styleFits('hip', rectangle, [0.5, 0, 0, 0])).toBe(false)
    // Mid-drag, a curved hip draws flat rather than not at all.
    expect(drawnStyle({ style: 'hip', nodes: rectangle, bulges: [0.5, 0, 0, 0] })).toBe('flat')
  })

  it('keeps its outline when restyled from a gable, with the gable’s finishes', () => {
    const gable = roofOf('gable')
    expect(restyled(gable, 'hip')).toMatchObject({ style: 'hip', slopes: gable.slopes, ends: gable.ends, nodes: rectangle })
  })
})

describe('ends left to "up to roof" walls (SPEC v15 rule 19)', () => {
  const ends = (roof: RoofShape, raised: [Vec2, Vec2][]) => areaOf(trianglesOf(roofGeometry(roof, WALL_HEIGHT, false, undefined, raised), GABLE_ENDS))

  it('draws a gable the same with no raised walls as before', () => {
    const roof = roofOf('gable', { pitchDegB: 45 })
    const plain = roofGeometry(roof)
    const none = roofGeometry(roof, WALL_HEIGHT, false, undefined, [])
    expect(Array.from(none.getAttribute('position').array)).toEqual(Array.from(plain.getAttribute('position').array))
    expect(none.groups).toEqual(plain.groups)
  })

  it('leaves a gable no end triangles when both end walls run up to the roof', () => {
    // The ridge runs along x, so the ends are on x = 0 and x = 4.
    const roof = roofOf('gable')
    expect(ends(roof, [])).toBeGreaterThan(0)
    expect(ends(roof, [[at(4, 0), at(4, 3)], [at(0, 3), at(0, 0)]])).toBe(0)
  })

  it('keeps the rest of the triangle where the wall runs along part of the end', () => {
    const roof = roofOf('gable')
    const whole = ends(roof, [])
    const half = ends(roof, [[at(4, 0), at(4, 1.5)]])
    expect(half).toBeGreaterThan(whole / 2)
    expect(half).toBeLessThan(whole)
  })

  it('counts a wall within 2 cm of the end line, and no further', () => {
    const roof = roofOf('gable')
    const whole = ends(roof, [])
    expect(ends(roof, [[at(4.015, 0), at(4.015, 3)]])).toBeLessThan(whole)
    expect(ends(roof, [[at(4.05, 0), at(4.05, 3)]])).toBeCloseTo(whole, 9)
  })

  it('leaves a shed its high side and its side triangles to the walls under them', () => {
    const roof = roofOf('shed', { highEdge: 1 })
    const whole = ends(roof, [])
    const withoutHigh = ends(roof, [[at(4, 0), at(4, 3)]])
    expect(withoutHigh).toBeLessThan(whole)
    expect(ends(roof, [[at(4, 0), at(4, 3)], [at(0, 0), at(4, 0)], [at(4, 3), at(0, 3)]])).toBe(0)
  })
})
