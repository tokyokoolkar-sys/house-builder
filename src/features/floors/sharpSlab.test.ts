// R3 corners: the floors' slab outlines at sharp walled corners, pinned as they were before a flat roof's sharp corner
// learnt to cover the walls' mitre. offsetPolygon is shared with the roofs; the floors never pass it the roofs' corner
// covers, so these must never change.
import { describe, expect, it } from 'vitest'
import type { HouseDoc, Vec2 } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { docWith, type Ends } from '../walls/testDocs'
import { flushOutline } from './flush'

const pts = (...xz: [number, number][]): Vec2[] => xz.map(([x, z]) => ({ x, z }))
const round = (outline: readonly Vec2[]) => outline.map(({ x, z }) => [Math.round(x * 1e9) / 1e9 + 0, Math.round(z * 1e9) / 1e9 + 0])

/** Walls round the outline's edges, each `thickness` thick and centred on its edge. */
function walled(nodes: readonly Vec2[], thickness: number): HouseDoc {
  const ends: Record<string, Ends> = {}
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    ends[`w${i}`] = [a.x, a.z, b.x, b.z]
  })
  const doc = docWith(ends)
  for (const wall of Object.values(doc.walls)) wall.thickness = thickness
  return doc
}

/**
 * Walls carrying each edge on past its far end (the end the edge runs to, wound as given), so every edge grows to the
 * wall's face and the corner between two grown edges is bevelled.
 */
function carried(nodes: readonly Vec2[], thickness: number): HouseDoc {
  const ends: Record<string, Ends> = {}
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    ends[`c${i}`] = [b.x, b.z, b.x + u.x * 3, b.z + u.z * 3]
  })
  const doc = docWith(ends)
  for (const wall of Object.values(doc.walls)) wall.thickness = thickness
  return doc
}

const wedge = (degrees: number, long = 5): Vec2[] => {
  const turn = (degrees * Math.PI) / 180
  return pts([0, 0], [long, 0], [long * Math.cos(turn), long * Math.sin(turn)])
}

const outlines: Record<string, Vec2[]> = {
  'right triangle (0,0)-(4,0)-(0,4)': pts([0, 0], [4, 0], [0, 4]),
  'triangle (0,0)-(6,0)-(0,1.5)': pts([0, 0], [6, 0], [0, 1.5]),
  '30 degree wedge': wedge(30),
}

describe('sharp slab outlines stay as they were (R3 corners)', () => {
  for (const [name, nodes] of Object.entries(outlines)) {
    for (const thickness of [0.15, 0.3]) {
      it(`${name}, ${thickness} walls`, () => {
        expect(round(flushOutline(walled(nodes, thickness), 'ground', nodes))).toMatchSnapshot()
        // Wound the other way round too.
        const back = [...nodes].reverse()
        expect(round(flushOutline(walled(back, thickness), 'ground', back))).toMatchSnapshot()
      })
    }
  }

  for (const [name, nodes] of Object.entries(outlines)) {
    for (const thickness of [0.15, 0.3]) {
      it(`${name}, ${thickness} walls carrying every edge on`, () => {
        const grown = flushOutline(carried(nodes, thickness), 'ground', nodes)
        expect(grown.length).toBeGreaterThan(nodes.length)
        expect(round(grown)).toMatchSnapshot()
        const back = [...nodes].reverse()
        expect(round(flushOutline(carried(back, thickness), 'ground', back))).toMatchSnapshot()
      })
    }
  }

  it("the reference houses' floors (the cottage has none)", () => {
    const floors = Object.entries(referenceHouses()).flatMap(([house, doc]) =>
      Object.values(doc.floors).map((floor) => [house, floor.id, round(flushOutline(doc, floor.levelId, floor.nodes))]),
    )
    expect(floors.length).toBeGreaterThan(0)
    expect(floors).toMatchSnapshot()
  })
})
