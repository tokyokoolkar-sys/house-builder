import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { distance, signedArea } from '../../core/geometry'
import type { HouseDoc } from '../../core/types'
import { insertWalls, type Segment } from './graph'
import { roomSegments, wallSegments } from './drawing'
import { computeRooms, type Room } from './rooms'
import { roomsFor } from './useRooms'
import { at, docWith, wall, type Ends } from './testDocs'
import { wallMidpoint } from './wallMath'

type Draw = ['room' | 'wall', ...Ends]

/** Builds a doc the way the tools do. */
function draw(...steps: Draw[]): HouseDoc {
  return steps.reduce((doc, [kind, x1, z1, x2, z2]) => {
    const segments = kind === 'room' ? roomSegments : wallSegments
    const result = insertWalls(doc, segments(at(x1, z1), at(x2, z2)))
    if (!('doc' in result)) throw new Error(JSON.stringify(result))
    return result.doc
  }, emptyDoc())
}

const areas = (doc: HouseDoc) =>
  computeRooms(doc)
    .map((room) => signedArea(room.polygon))
    .sort((a, b) => a - b)

const corners = (doc: HouseDoc, i = 0) => computeRooms(doc)[i].polygon.map(({ x, z }) => `${x},${z}`)

const square: Record<string, Ends> = {
  n: [0, 0, 4, 0],
  e: [4, 0, 4, 4],
  s: [4, 4, 0, 4],
  w: [0, 4, 0, 0],
}

describe('computeRooms', () => {
  it('finds one room in a drawn rectangle, wound with a positive signed area', () => {
    const doc = draw(['room', 0, 0, 4, 3])
    expect(Object.keys(doc.walls)).toHaveLength(4)
    expect(areas(doc)).toEqual([12])
    const [room] = computeRooms(doc)
    expect(room.polygon).toHaveLength(4)
    expect(room.wallIds).toEqual(Object.keys(doc.walls).sort())
    expect(room.id).toBe(room.wallIds.join('|'))
  })

  it('finds the room of a rectangle turned to any angle', () => {
    // At these a corner's two readings, the walls' ends and their crossing, round to different keys.
    for (const angle of [6.2372726689465345, 5.036490987623111, 3.718600351940841, 5.850967521592975, 4.529591873167083, 4.035998037951067, 6.120342303356156, 1.9994701370596886, 3.8503100841026754, 0.37]) {
      const [c, s] = [Math.cos(angle), Math.sin(angle)]
      for (const [x0, x1, z0, z1] of [[0.3, 5, -3, 3], ...Array.from({ length: 144 }, (_, k) => [0, 2 + (k % 12) / 2, 0, 2 + Math.floor(k / 12) / 2])]) {
        const [p, q, r, u] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => [x * c - z * s, x * s + z * c] as const)
        const doc = docWith({ a: [...p, ...q], b: [...q, ...r], c: [...r, ...u], d: [...u, ...p] })
        expect(areas(doc), `${angle} ${x1} ${z1}`).toEqual([expect.closeTo((x1 - x0) * (z1 - z0), 5)])
      }
    }
  })

  it('finds two rooms that share a wall', () => {
    const doc = draw(['room', 0, 0, 4, 3], ['room', 4, 0, 8, 3])
    expect(Object.keys(doc.walls)).toHaveLength(7)
    expect(areas(doc)).toEqual([12, 12])
  })

  it('finds both halves of a divided room', () => {
    expect(areas(draw(['room', 0, 0, 4, 4], ['wall', 2, 0, 2, 4]))).toEqual([8, 8])
  })

  it('leaves a spur out of the room and its walls', () => {
    const doc = draw(['room', 0, 0, 4, 4], ['wall', 2, 0, 2, 2])
    expect(areas(doc)).toEqual([16])
    expect(corners(doc)).not.toContain('2,2')
    const spur = Object.values(doc.walls).find((wall) => wall.b.z === 2 || wall.a.z === 2)!
    expect(computeRooms(doc)[0].wallIds).not.toContain(spur.id)
  })

  it('removes a spur that has bends and branches', () => {
    const doc = draw(['room', 0, 0, 6, 6], ['wall', 2, 0, 2, 2], ['wall', 2, 2, 4, 2], ['wall', 2, 2, 1, 2])
    expect(areas(doc)).toEqual([36])
    expect(corners(doc)).toHaveLength(5)
  })

  it('removes a spur the face walk happens to start on', () => {
    // Walls are visited by id, so the walk begins at the spur's free tip.
    const doc = docWith({
      a: [2, 2, 2, 0],
      n: [0, 0, 2, 0],
      n2: [2, 0, 4, 0],
      e: square.e,
      s: square.s,
      w: square.w,
    })
    const [room] = computeRooms(doc)
    expect(corners(doc)).not.toContain('2,2')
    expect(room.wallIds).toEqual(['e', 'n', 'n2', 's', 'w'])
    expect(signedArea(room.polygon)).toBe(16)
  })

  it('ignores a wall on the outside of a room', () => {
    const doc = draw(['room', 0, 0, 4, 4], ['wall', 4, 2, 6, 2])
    expect(areas(doc)).toEqual([16])
  })

  it('ignores an island wall inside a room', () => {
    expect(areas(draw(['room', 0, 0, 4, 4], ['wall', 1, 2, 3, 2]))).toEqual([16])
  })

  it('keeps a free-standing room inside a room as a room of its own', () => {
    expect(areas(draw(['room', 0, 0, 6, 6], ['room', 2, 2, 4, 4]))).toEqual([4, 36])
  })

  it('finds both rooms that touch at one corner only', () => {
    expect(areas(draw(['room', 0, 0, 2, 2], ['room', 2, 2, 5, 5]))).toEqual([4, 9])
  })

  it('finds all four rooms around a cross', () => {
    const doc = draw(['room', 0, 0, 4, 4], ['wall', 2, 0, 2, 4], ['wall', 0, 2, 4, 2])
    expect(areas(doc)).toEqual([4, 4, 4, 4])
  })

  it('drops a face under half a square metre', () => {
    const doc = docWith({
      n: [0, 0, 0.5, 0],
      e: [0.5, 0, 0.5, 0.5],
      s: [0.5, 0.5, 0, 0.5],
      w: [0, 0.5, 0, 0],
    })
    expect(computeRooms(doc)).toEqual([])
  })

  it('finds no room in three sides of a square', () => {
    const open = { n: square.n, e: square.e, s: square.s }
    expect(computeRooms(docWith(open))).toEqual([])
  })

  it('finds no room in an empty doc', () => {
    expect(computeRooms(emptyDoc())).toEqual([])
  })

  it('splits walls that cross or tee in a hand-built doc', () => {
    // Four long walls that overshoot, and a divider that only touches them.
    const doc = docWith({
      n: [-1, 0, 5, 0],
      s: [-1, 4, 5, 4],
      w: [0, -1, 0, 5],
      e: [4, -1, 4, 5],
      d: [2, 0, 2, 4],
    })
    expect(areas(doc)).toEqual([8, 8])
    expect(computeRooms(doc).map((room) => room.id)).toEqual(['d|e|n|s', 'd|n|s|w'])
  })

  it('does not double a room when walls overlap in a hand-built doc', () => {
    const doc = docWith({ ...square, extra: [1, 0, 3, 0] })
    expect(areas(doc)).toEqual([16])
  })

  it('gives the same rooms whatever order the walls are stored in', () => {
    const walls: Record<string, Ends> = { ...square, d: [2, 0, 2, 4] }
    walls.n = [0, 0, 2, 0]
    walls.s = [2, 4, 0, 4]
    walls.n2 = [2, 0, 4, 0]
    walls.s2 = [4, 4, 2, 4]
    const reversed = Object.fromEntries(Object.entries(walls).reverse())
    const rooms = computeRooms(docWith(walls))
    expect(rooms.map((room) => room.id)).toEqual(['d|e|n2|s2', 'd|n|s|w'])
    expect(computeRooms(docWith(reversed))).toEqual(rooms)
    expect(computeRooms(docWith(walls))).toEqual(rooms)
  })
})

/** Inserts curved or slanted segments the way a draw or a bend leaves them. */
function build(doc: HouseDoc, ...segments: Segment[]): HouseDoc {
  const result = insertWalls(doc, segments)
  if (!('doc' in result)) throw new Error(JSON.stringify(result))
  return result.doc
}

/** Adds walls exactly as given: shapes the pure room finder reads but the tools refuse to build. */
function placed(doc: HouseDoc, ...segments: Segment[]): HouseDoc {
  const walls = { ...doc.walls }
  segments.forEach(([a, b, bulge = 0], i) => {
    walls[`placed${i}`] = {
      id: `placed${i}`,
      levelId: 'ground',
      a,
      b,
      bulge,
      finish: {
        left: { kind: 'plaster', color: 'chalk' },
        right: { kind: 'plaster', color: 'chalk' },
      },
    }
  })
  return { ...doc, walls }
}

/** A full circle of radius r around (x, z) as its two halves, west to east. */
const circle = (x: number, z: number, r: number): Segment[] => [
  [at(x - r, z), at(x + r, z), r],
  [at(x - r, z), at(x + r, z), -r],
]

/** Sampled arcs run a little inside the true circle. */
const expectAreas = (doc: HouseDoc, ...expected: number[]) => {
  const found = areas(doc)
  expect(found).toHaveLength(expected.length)
  expected.forEach((area, i) => expect(Math.abs(found[i] - area) / area).toBeLessThan(0.01))
}

describe('computeRooms with diagonal and curved walls', () => {
  it('finds one round room in two half circles', () => {
    const doc = build(emptyDoc(), ...circle(0, 0, 3))
    expectAreas(doc, 9 * Math.PI)
    const [room] = computeRooms(doc)
    expect(room.wallIds).toEqual(Object.keys(doc.walls).sort())
    // 180° in 3° steps would be 60 per half; 3π m in 0.1 m steps is 95.
    expect(room.polygon).toHaveLength(190)
  })

  it('finds both halves of a round room with a wall across the middle', () => {
    expectAreas(build(emptyDoc(), ...circle(0, 0, 3), [at(-3, 0), at(3, 0)]), 4.5 * Math.PI, 4.5 * Math.PI)
  })

  it('splits a rectangle with a curved wall into two rooms that add up to it', () => {
    const doc = build(draw(['room', 0, 0, 4, 4]), [at(0, 2), at(4, 2), 1])
    const [small, large] = areas(doc)
    expect(computeRooms(doc)).toHaveLength(2)
    expect(small + large).toBeCloseTo(16, 9)
    // The arch is a segment of a circle of radius 2.5: r²θ/2 − chord × (r − h) / 2.
    const cap = 6.25 * 2 * Math.atan(0.5) - 4 * 0.75
    expect(small).toBeCloseTo(8 - cap, 1)
  })

  it('finds a 45° diamond room', () => {
    const doc = build(
      emptyDoc(),
      [at(0, -2), at(2, 0)],
      [at(2, 0), at(0, 2)],
      [at(0, 2), at(-2, 0)],
      [at(-2, 0), at(0, -2)],
    )
    expect(areas(doc)).toEqual([8])
  })

  it('leaves a curved spur out of the room', () => {
    const doc = placed(draw(['room', 0, 0, 4, 4]), [at(0, 0), at(2, 2), 0.5])
    expect(areas(doc)).toEqual([16])
    expect(computeRooms(doc)[0].polygon).toHaveLength(4)
  })

  it('tells apart walls that leave a point the same way: a round room touching a side', () => {
    // Radius 2 around (4, 2) touches z = 0 at (4, 0), tangent to that wall.
    const quarter = 2 * (1 - Math.SQRT1_2)
    const doc = placed(
      emptyDoc(),
      [at(0, 0), at(4, 0)],
      [at(4, 0), at(8, 0)],
      [at(8, 0), at(8, 8)],
      [at(8, 8), at(0, 8)],
      [at(0, 8), at(0, 0)],
      [at(2, 2), at(4, 0), quarter],
      [at(4, 0), at(6, 2), quarter],
      [at(2, 2), at(6, 2), -2],
    )
    expectAreas(doc, 4 * Math.PI, 64 - 4 * Math.PI)
  })

  it('tells apart circles that touch from inside', () => {
    const doc = placed(emptyDoc(), ...circle(0, 0, 3), ...circle(-2, 0, 1))
    expectAreas(doc, Math.PI, 9 * Math.PI - Math.PI)
  })

  it('finds both circles that touch from outside', () => {
    expectAreas(placed(emptyDoc(), ...circle(-2, 0, 2), ...circle(1, 0, 1)), Math.PI, 4 * Math.PI)
  })

  it('splits an arc another wall only crosses in a hand-built doc', () => {
    const doc = docWith({
      a: [-3, 0, 3, 0],
      b: [-3, 0, 3, 0],
      d: [0, -5, 0, 5],
    })
    doc.walls.a.bulge = 3
    doc.walls.b.bulge = -3
    expectAreas(doc, 4.5 * Math.PI, 4.5 * Math.PI)
  })

  it('does not double a room when arcs repeat in a hand-built doc', () => {
    const doc = docWith({
      a: [-3, 0, 3, 0],
      b: [-3, 0, 3, 0],
      again: [3, 0, -3, 0],
    })
    doc.walls.a.bulge = 3
    doc.walls.b.bulge = -3
    doc.walls.again.bulge = -3
    expectAreas(doc, 9 * Math.PI)
  })
})

describe('roomsFor', () => {
  const round = () => build(emptyDoc(), ...circle(0, 0, 3))

  it('hands back the same rooms until the wall geometry changes', () => {
    const doc = round()
    const rooms = roomsFor(doc)
    const painted = structuredClone(doc)
    Object.values(painted.walls)[0].finish.left = {
      kind: 'plaster',
      color: 'ink',
    }
    expect(roomsFor(painted)).toBe(rooms)
    const bent = structuredClone(doc)
    Object.values(bent.walls)[0].bulge /= 2
    expect(roomsFor(bent)).not.toBe(rooms)
    expect(roomsFor(bent)).toEqual(computeRooms(bent))
  })

  it.each(['a', 'b'] as const)("notices a wall's %s end moving", (end) => {
    const doc = draw(['room', 0, 0, 4, 4])
    const rooms = roomsFor(doc)
    const moved = structuredClone(doc)
    Object.values(moved.walls)[0][end].x += 1
    expect(roomsFor(moved)).not.toBe(rooms)
  })
})

describe('a room outline', () => {
  const outlineOf = (doc: HouseDoc, i = 0) => computeRooms(doc)[i].outline

  it('gives a drawn rectangle its 4 corners and straight edges, wound like the polygon', () => {
    const { nodes, bulges } = outlineOf(draw(['room', 0, 0, 4, 3]))
    expect(nodes).toHaveLength(4)
    expect(bulges).toEqual([0, 0, 0, 0])
    expect(signedArea(nodes)).toBeCloseTo(12)
  })

  it('merges a straight side that a T-junction splits', () => {
    // The stub on the north side splits it at (2, 0) without making a room.
    const doc = draw(['room', 0, 0, 4, 3], ['wall', 2, 0, 2, -2])
    const { nodes } = outlineOf(doc)
    expect(nodes.map(({ x, z }) => `${x},${z}`).sort()).toEqual(['0,0', '0,3', '4,0', '4,3'])
  })

  /** Each arc's midpoint, from its nodes and bulge, lies on the room's sampled boundary. */
  const expectArcsOnBoundary = (room: Room) => {
    const { nodes, bulges } = room.outline
    bulges.forEach((bulge, i) => {
      if (bulge === 0) return
      const middle = wallMidpoint({
        ...wall('x', [0, 0, 1, 0]),
        a: nodes[i],
        b: nodes[(i + 1) % nodes.length],
        bulge,
      })
      const nearest = Math.min(...room.polygon.map((p) => distance(p, middle)))
      expect(nearest).toBeLessThan(0.15)
    })
  }

  it('gives a round room 2 points joined by two arcs bowing out to opposite sides', () => {
    const [room] = computeRooms(build(emptyDoc(), ...circle(0, 0, 3)))
    expect(room.outline.nodes).toHaveLength(2)
    expect(room.outline.bulges.map((b) => Math.abs(b))).toEqual([expect.closeTo(3, 9), expect.closeTo(3, 9)])
    expectArcsOnBoundary(room)
  })

  it('keeps the curve of a curved wall that splits a rectangle, bowing the way the room does', () => {
    const rooms = computeRooms(build(draw(['room', 0, 0, 4, 4]), [at(0, 2), at(4, 2), 1]))
    expect(rooms).toHaveLength(2)
    for (const room of rooms) {
      expect(room.outline.nodes).toHaveLength(4)
      expect(room.outline.bulges.filter((b) => b !== 0).map((b) => Math.abs(b))).toEqual([expect.closeTo(1, 9)])
      expectArcsOnBoundary(room)
    }
  })
})
