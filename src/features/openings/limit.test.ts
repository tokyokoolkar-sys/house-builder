import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Id, RoofShape, Vec2, Wall } from '../../core/types'
import { openingTopFor, shownMetres } from './limit'
import { overLimit } from './stand'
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
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: '#a0927f' },
    ...patch,
  }
}

const top = (doc: HouseDoc, id = 'g0') => openingTopFor(doc, doc.walls[id])

describe('openingTopFor: an opening may reach its own wall top', () => {
  it('is the wall top on the top level', () => {
    expect(top(house())).toBe(3)
  })

  it('is the wall top under the slab of a room upstairs: no 0.3 m margin any more', () => {
    const doc = house(1)
    room(doc, 'u', 'l1')
    expect(top(doc)).toBe(3)
  })

  it('is the same beside or under a void', () => {
    const doc = house(1)
    room(doc, 'u', 'l1')
    doc.voids.v = {
      id: 'v',
      levelId: 'l1',
      nodes: [at(1, -0.5), at(3, -0.5), at(3, 1), at(1, 1)],
      railing: true,
      railingFinish: { kind: 'metal', color: '#6e757d' },
    }
    expect(top(doc)).toBe(3)
  })

  it("ignores a terrace: it sits on the wall tops, never hangs below them", () => {
    const doc = house(1)
    roof(doc)
    expect(top(doc)).toBe(3)
    roof(doc, { slabThickness: 0.5, baseOffset: -0.1 })
    expect(top(doc)).toBe(3)
  })

  it("is a tall wall's own top, whatever slabs it rises through", () => {
    const doc = house(2)
    doc.walls.g0.heightTo = 'l1'
    room(doc, 'u', 'l2')
    // Level 1's wall top: 3 + 0.2 + 3.
    expect(top(doc)).toBe(6.2)
    doc.walls.g0.height = 4.5
    delete doc.walls.g0.heightTo
    expect(top(doc)).toBe(4.5)
  })

  it("measures from the wall's own floor upstairs", () => {
    const doc = house(2)
    room(doc, 'u', 'l1')
    room(doc, 'v', 'l2')
    expect(top(doc, 'u0')).toBe(3)
  })
})

describe('specProblem: the top may touch the wall top', () => {
  const hole = (sill: number, height: number) => ({
    ...OPENING_PRESETS.windowSmall,
    sill,
    height,
  })

  it('takes a window exactly at the wall top, under a slab too, and refuses one above it', () => {
    const under = house(1)
    room(under, 'u', 'l1')
    expect(specProblem(under, 'g0', hole(1.2, 1.8), 2)).toBeNull()
    // v44 (SPEC v44 rule 3d): with a wall above on its line, the window carries on up, but may not end in the floor.
    expect(specProblem(under, 'g0', hole(1.2, 1.9), 2)).toBe("It can't end inside the floor")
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

describe('overLimit: an opening a lowered wall has left behind', () => {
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

  it('is null for an opening that fits, one at exactly the wall top, and one under a slab', () => {
    expect(opened(house(), 1.2, 1.8)).toBeNull()
    expect(opened(house(), 0.6, 2.4)).toBeNull()
    const doc = house(1)
    room(doc, 'u', 'l1')
    expect(opened(doc, 1.2, 1.8)).toBeNull()
  })

  it('is the limit once the level is lowered under it', () => {
    const doc = house(1)
    doc.levels[0].height = 2.6
    expect(opened(doc, 1.2, 1.8)).toBe(2.6)
  })
})
