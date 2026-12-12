import { describe, expect, it } from 'vitest'
import { SLAB_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { GROUND_LEVEL_ID } from '../../core/constants'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { freeEdgeRailings } from './railingPlace'

const at = (x: number, z: number): Vec2 => ({ x, z })
const deck = [at(2, -6), at(2, 5), at(7, 5), at(7, -10), at(5, -10), at(5, -6)]

const wall = (id: string, levelId: string, a: Vec2, b: Vec2): Wall =>
  ({ id, levelId, a, b, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }) as Wall

function roofOn(levelId: string, nodes: Vec2[]): RoofShape {
  return {
    id: 'deck',
    levelId,
    nodes,
    bulges: nodes.map(() => 0),
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0),
    baseOffset: 0,
    slabThickness: SLAB_THICKNESS,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
}

/** The deck is a ground-level roof; the level above starts at its top, so its walls stand on the deck. */
function deckHouse(upperWalls: Wall[]): HouseDoc {
  const walls: Record<string, Wall> = {}
  deck.forEach((p, i) => {
    const q = deck[(i + 1) % deck.length]
    walls['g' + i] = wall('g' + i, GROUND_LEVEL_ID, p, q)
  })
  upperWalls.forEach((w) => (walls[w.id] = w))
  return {
    ...emptyDoc(),
    levels: [{ id: GROUND_LEVEL_ID, height: 2.7 }, { id: 'up', height: 2.7 }],
    walls,
    roofs: { deck: roofOn(GROUND_LEVEL_ID, deck) },
  }
}

const key = (p: Vec2) => p.x + ',' + p.z

describe('a roof edge is covered only by a wall standing on the roof (SPEC v15 rule 9)', () => {
  it('the parapet runs round the three open sides only, not along the walls under the deck', () => {
    const upper = [
      wall('u1', 'up', at(2, -6), at(2, 5)),
      wall('u2', 'up', at(2, -6), at(5, -6)),
    ]
    const doc = deckHouse(upper)
    const made = freeEdgeRailings(doc, { kind: 'roof', id: 'deck' }, () => 'new')
    expect(made).toHaveLength(1)
    expect(made[0].kind).toBe('solid')
    expect(made[0].nodes.map(key).sort()).toEqual([at(2, 5), at(7, 5), at(7, -10), at(5, -10), at(5, -6)].map(key).sort())
  })

  it('on a top-level roof with nothing above, every edge is free', () => {
    const doc: HouseDoc = { ...emptyDoc(), roofs: { deck: roofOn(GROUND_LEVEL_ID, deck) }, walls: {} }
    const made = freeEdgeRailings(doc, { kind: 'roof', id: 'deck' }, () => 'new')
    expect(made).toHaveLength(1)
    expect(made[0].nodes.length).toBe(deck.length + 1)
  })
})
