// v20 (SPEC v20 rule 2): a parapet follows its roof's top: the level's height, the roof's base offset and thickness.
import { beforeEach, describe, expect, it } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { freeEdgeRailings, railingOf } from '../features/railings/railingPlace'
import { commitRoof } from '../features/roofs/edit'
import { setLevelHeight } from './levels'
import { carryParapets, parapetEdge, parapetsOf, roofTopOnLevel } from './parapets'
import { useHouse } from './store'
import type { HouseDoc, RoofShape } from './types'
import { useUI } from './ui'

const house = () => useHouse.getState()
const doc = () => house().doc
const porchOf = (d: HouseDoc): RoofShape => Object.values(d.roofs).find((r) => r.style === 'flat')!

/** The cottage with a parapet round its porch roof, a bars railing on a 0.45 platform, and a railing on the porch but off its edge. */
function parapetCottage(overhang = 0): HouseDoc {
  const base = referenceHouses().cottage
  const flat = porchOf(base)
  const roof = { ...flat, overhangs: flat.overhangs.map(() => overhang) }
  const d: HouseDoc = { ...base, roofs: { ...base.roofs, [roof.id]: roof }, floors: { ...base.floors }, railings: { ...base.railings } }
  const [parapet] = freeEdgeRailings(d, { kind: 'roof', id: roof.id }, () => 'parapet')
  d.railings.parapet = parapet
  d.floors.deck = {
    id: 'deck',
    levelId: 'ground',
    nodes: [{ x: 2, z: -2 }, { x: 3.5, z: -2 }, { x: 3.5, z: 0 }, { x: 2, z: 0 }],
    finish: { kind: 'oak', color: '#be9060' },
    height: 0.45,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  d.railings.bars = railingOf('bars', 'ground', [{ x: 2, z: 0 }, { x: 3.5, z: 0 }], 'bars', 0.45)
  d.railings.inside = railingOf('inside', 'ground', [{ x: -2, z: 4 }, { x: -1, z: 4 }], 'solid', 3.2)
  return d
}

const bases = () => Object.fromEntries(['parapet', 'bars', 'inside'].map((id) => [id, doc().railings[id].base]))

beforeEach(() => {
  house().load(parapetCottage())
  useUI.setState({ toasts: [], selection: null, selected: [], tool: 'select', activeLevelId: 'ground' })
})

describe("a roof's parapets (SPEC v20 rule 2)", () => {
  it('are the railings at its top whose nodes lie on its drawn edge', () => {
    expect(doc().railings.parapet.base).toBe(3.2)
    expect(parapetsOf(doc(), porchOf(doc()))).toEqual(['parapet'])
  })

  it("with an overhang, the runs along the overhang's edge", () => {
    const d = parapetCottage(0.3)
    const roof = porchOf(d)
    expect(parapetEdge(roof)[0].x).toBeCloseTo(-3.4, 9)
    expect(parapetsOf(d, roof)).toEqual(['parapet'])
  })
})

describe('a parapet follows its roof (SPEC v20 rule 2)', () => {
  it("rises with its level's height, 3.0 to 3.3, in one commit: one undo puts both back", () => {
    const steps = house().past.length
    expect(setLevelHeight('ground', 3.3)).toBe(true)
    expect(house().past.length).toBe(steps + 1)
    expect(bases()).toEqual({ parapet: 3.5, bars: 0.45, inside: 3.2 })
    house().undo()
    expect(doc().levels[0].height).toBe(3)
    expect(bases()).toEqual({ parapet: 3.2, bars: 0.45, inside: 3.2 })
  })

  it('moves with the roof\'s base offset', () => {
    const roof = porchOf(doc())
    commitRoof('Change roof above walls', roof, { ...roof, baseOffset: 0.5 })
    expect(bases()).toEqual({ parapet: 3.7, bars: 0.45, inside: 3.2 })
  })

  it('moves with the slab thickness', () => {
    const roof = porchOf(doc())
    commitRoof('Change roof thickness', roof, { ...roof, slabThickness: 0.3 })
    expect(bases()).toEqual({ parapet: 3.3, bars: 0.45, inside: 3.2 })
  })

  it('on an overhang\'s edge moves too', () => {
    house().load(parapetCottage(0.3))
    expect(setLevelHeight('ground', 3.3)).toBe(true)
    expect(doc().railings.parapet.base).toBe(3.5)
  })

  it('a change that leaves the top where it was moves nothing', () => {
    const roof = porchOf(doc())
    commitRoof('Change roof finish', roof, { ...roof, ends: { kind: 'plaster', color: 'chalk' } })
    expect(bases()).toEqual({ parapet: 3.2, bars: 0.45, inside: 3.2 })
  })

  it('stops at 0 when the top goes below its level\'s floor', () => {
    const d = structuredClone(parapetCottage())
    const roof = porchOf(d)
    const before = roofTopOnLevel(d, roof)
    roof.baseOffset = -4
    carryParapets(d, roof.id, before)
    expect(d.railings.parapet.base).toBeUndefined()
    expect(d.railings.inside.base).toBe(3.2)
  })
})
