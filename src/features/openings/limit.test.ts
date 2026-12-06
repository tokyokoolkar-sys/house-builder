import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Id, RoofShape, Vec2, Wall } from '../../core/types'
import { openingTopFor, overLimit, shownMetres } from './limit'
import { specProblem } from './placement'

const at = (x: number, z: number): Vec2 => ({ x, z })
const CORNERS = [at(0, 0), at(4, 0), at(4, 4), at(0, 4)]

/** A 4 m square room on a level: `<prefix>0` runs along z = 0 from x = 0 to 4. */
function room(doc: HouseDoc, prefix: string, levelId: Id): void {
  CORNERS.forEach((a, i) => {
    const wall: Wall = {
      id: `${prefix}${i}`,
      levelId,
      a,
      b: CORNERS[(i + 1) % 4],
      bulge: 0,
      finish: {
        left: { kind: 'plaster', color: 'chalk' },
        right: { kind: 'plaster', color: 'chalk' },
      },
    }
    doc.walls[wall.id] = wall
  })
}

/** A ground room (walls g0..g3) under `above` empty 3 m levels l1, l2. */
function house(above = 0): HouseDoc {
  const doc = emptyDoc()
  for (let i = 1; i <= above; i++) doc.levels.push({ id: `l${i}`, height: 3 })
  room(doc, 'g', 'ground')
  return doc
}

function roof(doc: HouseDoc, patch: Partial<RoofShape> = {}): void {
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: CORNERS,
    bulges: [0, 0, 0, 0],
    style: 'flat',
    pitchDeg: 35,
    ridgeAlongFirstEdge: true,
    overhang: 0.3,
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
    ...patch,
  }
}

/** The limit at the middle of the ground wall along z = 0 (or another wall, or spot). */
const top = (doc: HouseDoc, id = 'g0', offset = 2) => openingTopFor(doc, doc.walls[id], offset)

describe('openingTopFor: what stands on the wall decides', () => {
  it('lets an opening reach the wall top on the top level', () => {
    expect(top(house())).toBe(3)
  })

  it('keeps 10 cm of wall under the slab of a room upstairs', () => {
    const doc = house(1)
    room(doc, 'u', 'l1')
    expect(top(doc)).toBe(2.7)
  })

  it('is flush where the level above has no floor', () => {
    expect(top(house(1))).toBe(3)
  })

  it("is flush under a void, and not beside it: judged at the opening's own middle", () => {
    const doc = house(1)
    room(doc, 'u', 'l1')
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: [at(1, -0.5), at(3, -0.5), at(3, 1), at(1, 1)],
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    expect(top(doc, 'g0', 2)).toBe(3)
    expect(top(doc, 'g0', 0.5)).toBe(2.7)
  })

  it("reaches a terrace's underside under a hung flat roof", () => {
    const doc = house(1)
    roof(doc)
    expect(top(doc)).toBe(2.805)
    roof(doc, { slabThickness: 0.3 })
    expect(top(doc)).toBe(2.705)
    roof(doc, { baseOffset: -0.1 })
    expect(top(doc)).toBe(2.705)
  })

  it('never goes above the wall top under a raised terrace', () => {
    const doc = house(1)
    roof(doc, { baseOffset: 0.5 })
    expect(top(doc)).toBe(3)
  })

  it('ignores a roof that does not cover the spot, and a roof that is not hung', () => {
    const doc = house(1)
    roof(doc, { nodes: [at(6, 6), at(8, 6), at(8, 8), at(6, 8)] })
    expect(top(doc)).toBe(3)
    roof(doc, { style: 'gable' })
    expect(top(doc)).toBe(3)
  })

  it('ignores a flat roof on the top level, which stands on the walls', () => {
    const doc = house()
    roof(doc)
    expect(top(doc)).toBe(3)
  })

  it("uses a tall wall's own top: under the slab of the level it ends at", () => {
    const doc = house(2)
    doc.walls.g0.heightTo = 'l1'
    room(doc, 'u', 'l2')
    expect(top(doc)).toBe(5.7)
  })

  it('passes the slabs a tall wall rises through, up to its own top', () => {
    const doc = house(1)
    doc.walls.g0.height = 4.5
    room(doc, 'u', 'l1')
    expect(top(doc)).toBe(4.5)
  })

  it("reaches the underside of a terrace on top of a tall wall's last level", () => {
    const doc = house(2)
    doc.walls.g0.heightTo = 'l1'
    roof(doc, { levelId: 'l1' })
    expect(top(doc)).toBe(5.805)
  })

  it("measures from the wall's own floor upstairs", () => {
    const doc = house(2)
    room(doc, 'u', 'l1')
    room(doc, 'v', 'l2')
    expect(top(doc, 'u0')).toBe(2.7)
  })
})

describe('specProblem uses the limit at the offset', () => {
  const hole = (sill: number, height: number) => ({
    ...OPENING_PRESETS.windowSmall,
    sill,
    height,
  })

  it('names the limit under a slab, a terrace and nothing', () => {
    const under = house(1)
    room(under, 'u', 'l1')
    expect(specProblem(under, 'g0', hole(1.2, 1.6), 2)).toBe('Too tall: the top may reach 2.7 m here')

    const terrace = house(1)
    roof(terrace)
    expect(specProblem(terrace, 'g0', hole(1.2, 1.6), 2)).toBeNull()
    // 2.805 is shown rounded down, so the number named can always be reached.
    expect(specProblem(terrace, 'g0', hole(1.2, 1.7), 2)).toBe('Too tall: the top may reach 2.8 m here')

    expect(specProblem(house(), 'g0', hole(1.2, 1.8), 2)).toBeNull()
    expect(specProblem(house(), 'g0', hole(1.2, 1.9), 2)).toBe('Too tall: the top may reach 3 m here')
  })

  it('takes a 5 m window on a wall that reaches Level 1 top', () => {
    const doc = house(1)
    doc.walls.g0.heightTo = 'l1'
    expect(specProblem(doc, 'g0', hole(0.5, 5), 2)).toBeNull()
  })

  it('shows metres rounded down to the centimetre', () => {
    expect(shownMetres(2.805)).toBe(2.8)
    expect(shownMetres(2.855)).toBe(2.85)
    expect(shownMetres(2.7)).toBe(2.7)
    expect(shownMetres(5.7)).toBe(5.7)
  })
})

describe('overLimit: an opening the house has grown over', () => {
  const opened = (doc: HouseDoc, sill: number, height: number) => {
    doc.openings.x = {
      id: 'x',
      wallId: 'g0',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowSmall),
      sill,
      height,
    }
    return overLimit(doc, doc.openings.x)
  }

  it('is null for an opening that still fits, flush or float noise included', () => {
    expect(opened(house(), 1.2, 1.8)).toBeNull()
    expect(opened(house(), 0.6, 2.4)).toBeNull()
  })

  it('is the limit for one that now stands above it', () => {
    const doc = house(1)
    room(doc, 'u', 'l1')
    expect(opened(doc, 1.2, 1.8)).toBe(2.7)
  })
})
