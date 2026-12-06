import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS, WALL_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { parseDoc } from '../../core/save'
import type { HouseDoc, Vec2 } from '../../core/types'
import { computeRooms, type Room } from '../walls'
import { closingError, CONE_MESSAGE, GABLE_MESSAGE } from './draft'
import { circleOf, isSimpleOutline } from './outline'
import { newRoof, roofOutlineOfRoom, roomAt } from './room'
import { roofGeometry } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })

function docWith(...walls: [Vec2, Vec2, number][]): HouseDoc {
  const doc = emptyDoc()
  walls.forEach(([a, b, bulge], i) => {
    doc.walls[`w${i}`] = {
      id: `w${i}`,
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
  return doc
}

const SETTINGS = {
  levelId: 'ground',
  style: 'cone' as const,
  pitchDeg: 40,
  pitchDegB: 40,
  ridgeAlongFirstEdge: true,
  overhang: 0.4,
  baseOffset: 0.1,
  slabThickness: 0.2,
}

const tower = () => computeRooms(docWith([at(-2, 0), at(2, 0), 2], [at(2, 0), at(-2, 0), 2]))

describe('roofing a round tower', () => {
  it('makes a cone roof of two half-circle walls, with its apex over the centre', () => {
    const [room] = tower()
    const roof = newRoof('r', roofOutlineOfRoom(room.outline), SETTINGS)
    expect(closingError(roof.nodes, roof.style, roof.bulges)).toBeNull()
    expect(circleOf(roof.nodes, roof.bulges)!.radius).toBeCloseTo(2, 6)

    const geometry = roofGeometry(roof)
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    // A 2 m radius plus the 0.4 overhang, and the 0.075 m from the outline to the outer wall face.
    const run = 2 + 0.4 + 0.075
    expect(min.y).toBeCloseTo(WALL_HEIGHT + 0.1, 5)
    expect(max.y).toBeCloseTo(WALL_HEIGHT + 0.1 + run * Math.tan((40 * Math.PI) / 180), 5)
    expect(max.x).toBeCloseTo(run, 1)
    expect(min.x).toBeCloseTo(-run, 1)
  })

  it('is a roof the save format accepts', () => {
    const [room] = tower()
    const doc = emptyDoc()
    doc.roofs.r = newRoof('r', roofOutlineOfRoom(room.outline), SETTINGS)
    const parsed = parseDoc(JSON.stringify(doc))
    expect(parsed).not.toBeInstanceOf(Error)
    expect((parsed as HouseDoc).roofs.r).toEqual(doc.roofs.r)
  })
})

describe('roofOutlineOfRoom', () => {
  it('gives a half-circle room a third point, so no 2-point outline has a straight edge', () => {
    const [room] = computeRooms(docWith([at(-2, 0), at(2, 0), 2], [at(2, 0), at(-2, 0), 0]))
    const outline = roofOutlineOfRoom(room.outline)
    expect(outline.nodes).toHaveLength(3)
    expect(outline.bulges.filter((b) => b !== 0)).toHaveLength(1)
    expect(isSimpleOutline(outline.nodes, outline.bulges)).toBe(true)
  })

  it('copies a rectangle as it is, apart from the room', () => {
    const square = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
    const [room] = computeRooms(docWith(...square.map((a, i) => [a, square[(i + 1) % 4], 0] as [Vec2, Vec2, number])))
    const outline = roofOutlineOfRoom(room.outline)
    expect(outline).toEqual(room.outline)
    expect(outline.nodes[0]).not.toBe(room.outline.nodes[0])
  })
})

describe('style rules for a room', () => {
  it('refuses a gable on a tower and a cone on a rectangle', () => {
    const [room] = tower()
    const round = roofOutlineOfRoom(room.outline)
    expect(closingError(round.nodes, 'gable', round.bulges)).toBe(GABLE_MESSAGE)
    expect(closingError([at(0, 0), at(4, 0), at(4, 3), at(0, 3)], 'cone', [0, 0, 0, 0])).toBe(CONE_MESSAGE)
  })
})

describe('roomAt', () => {
  const room = (id: string, from: number, to: number): Room => ({
    id,
    polygon: [at(from, from), at(to, from), at(to, to), at(from, to)],
    outline: { nodes: [], bulges: [] },
    wallIds: [],
  })

  it('gives the room under the point, the smallest where one lies inside another', () => {
    const rooms = [room('outer', 0, 10), room('inner', 2, 4)]
    expect(roomAt(at(3, 3), rooms)?.id).toBe('inner')
    expect(roomAt(at(8, 8), rooms)?.id).toBe('outer')
    expect(roomAt(at(11, 3), rooms)).toBeNull()
  })

  it('is not fooled by openings, which are not walls', () => {
    const doc = docWith([at(-2, 0), at(2, 0), 2], [at(2, 0), at(-2, 0), 2])
    doc.openings.o = {
      id: 'o',
      wallId: 'w0',
      offset: 3,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.door),
    }
    expect(roomAt(at(0, 0), computeRooms(doc))).not.toBeNull()
  })
})
