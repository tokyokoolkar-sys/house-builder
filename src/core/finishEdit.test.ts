import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import {
  columnPart,
  floorSidesPart,
  floorTopPart,
  openingFramePart,
  openingLeafPart,
  railingPart,
  railingRailPart,
  railingToolPart,
  railingToolRailPart,
  roofEndsPart,
  roofSlopeKinds,
  roofSlopesPart,
  setBand,
  setPartColor,
  setPartKind,
  stairFramePart,
  stairPart,
  stepBand,
  wallBandPart,
  wallSidePart,
} from './finishEdit'
import { NATURAL } from './finishes'
import { styledRailing, styledStair, styledVoid } from './stairStyles'
import { useHouse } from './store'
import type { HouseDoc } from './types'

const wall = (): HouseDoc['walls'][string] => ({
  id: 'w',
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
})

beforeEach(() => {
  const doc = emptyDoc()
  doc.walls.w = wall()
  doc.openings.o = {
    id: 'o',
    wallId: 'w',
    offset: 2,
    flip: false,
    width: 1,
    height: 2.1,
    sill: 0,
    fill: 'door',
    style: 'classic',
    panes: { across: 1, down: 1 },
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
  }
  doc.floors.f = {
    id: 'f',
    levelId: 'ground',
    nodes: [],
    finish: { kind: 'oak', color: '#be9060' },
    height: 0.3,
    sideFinish: { kind: 'plaster', color: 'chalk' },
  }
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: [],
    bulges: [],
    style: 'gable',
    pitchDeg: 30,
    pitchDegB: 30,
    ridgeAlongFirstEdge: true,
    overhangs: [],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: '#9c5b3e' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 0 }, section: 'round', width: 0.3, height: 3, finish: { kind: 'metal', color: '#6e757d' } }
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
  doc.voids.v = { id: 'v', levelId: 'up', nodes: [], railing: true, railingFinish: { kind: 'metal', color: '#6e757d' } }
  doc.railings.v = { id: 'v', levelId: 'ground', nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'bars', height: 1, finish: { kind: 'metal', color: '#6e757d' } }
  useHouse.getState().load(doc)
})

const house = () => useHouse.getState()
const labels = () => house().past.map((entry) => entry.label)

describe('setPartColor', () => {
  it('is one commit that keeps the kind', () => {
    expect(setPartColor(wallSidePart('w', 'left'), 'sage')).toBe(true)
    expect(house().doc.walls.w.finish.left).toEqual({ kind: 'plaster', color: 'sage' })
    expect(labels()).toEqual(['Wall colour'])
    house().undo()
    expect(house().doc.walls.w.finish.left.color).toBe('chalk')
  })

  it('commits nothing when the colour is already set', () => {
    expect(setPartColor(wallSidePart('w', 'left'), 'chalk')).toBe(false)
    expect(labels()).toEqual([])
  })

  it('leaves the other side alone and replaces the finish object', () => {
    const before = house().doc.walls.w.finish.right
    setPartColor(wallSidePart('w', 'left'), 'sage')
    expect(house().doc.walls.w.finish.right).toEqual(before)
  })

  it('remembers a custom colour in the same commit, newest first', () => {
    setPartColor(wallSidePart('w', 'left'), '#112233')
    expect(house().doc.customColors).toEqual(['#112233'])
    expect(house().past).toHaveLength(1)
    setPartColor(wallSidePart('w', 'right'), '#445566')
    setPartColor(wallSidePart('w', 'left'), '#445566')
    setPartColor(wallSidePart('w', 'right'), '#112233')
    expect(house().doc.customColors).toEqual(['#112233', '#445566'])
  })

  it('moves a re-picked custom colour to the front', () => {
    for (const color of ['#000001', '#000002', '#000003'] as const) setPartColor(wallSidePart('w', 'left'), color)
    setPartColor(wallSidePart('w', 'right'), '#000001')
    expect(house().doc.customColors).toEqual(['#000001', '#000003', '#000002'])
  })

  it('drops the oldest when a ninth custom colour arrives', () => {
    for (let i = 1; i <= 9; i++) setPartColor(wallSidePart('w', 'left'), `#00000${i}`)
    const customs = house().doc.customColors
    expect(customs).toHaveLength(8)
    expect(customs[0]).toBe('#000009')
    expect(customs).not.toContain('#000001')
  })

  it('never adds a palette colour to the customs', () => {
    setPartColor(wallSidePart('w', 'left'), 'sage')
    expect(house().doc.customColors).toEqual([])
  })

  it('does nothing for an object that is gone', () => {
    expect(setPartColor(wallSidePart('nope', 'left'), 'sage')).toBe(false)
    expect(labels()).toEqual([])
  })
})

describe('setPartKind', () => {
  it('takes the new kind its own colour when the old colour was the old kind’s own', () => {
    setPartKind(floorTopPart('f'), 'carpet')
    expect(house().doc.floors.f.finish).toEqual({ kind: 'carpet', color: NATURAL.floor.carpet })
    expect(labels()).toEqual(['Floor finish'])
  })

  it('keeps a colour the user chose', () => {
    setPartColor(wallSidePart('w', 'left'), 'sage')
    setPartKind(wallSidePart('w', 'left'), 'brick')
    expect(house().doc.walls.w.finish.left).toEqual({ kind: 'brick', color: 'sage' })
  })

  it('commits nothing for the kind already set', () => {
    expect(setPartKind(wallSidePart('w', 'left'), 'plaster')).toBe(false)
    expect(labels()).toEqual([])
  })
})

describe('the other parts', () => {
  it('edits the frame, the door leaf, the platform sides, roof ends, columns, stairs and railings', () => {
    setPartColor(openingFramePart('o'), 'ink')
    setPartColor(openingLeafPart('o'), 'forest')
    setPartColor(floorSidesPart('f'), 'sky')
    setPartKind(roofEndsPart('r'), 'brick')
    setPartKind(columnPart('c'), 'wood')
    setPartKind(stairPart('s'), 'concrete')
    setPartKind(railingPart('v'), 'painted')
    const doc = house().doc
    expect(doc.openings.o.frame.color).toBe('ink')
    expect(doc.openings.o.leaf.color).toBe('forest')
    expect(doc.floors.f.sideFinish.color).toBe('sky')
    expect(doc.roofs.r.ends.kind).toBe('brick')
    expect(doc.columns.c.finish.kind).toBe('wood')
    expect(doc.stairs.s.finish).toEqual({ kind: 'concrete', color: NATURAL.stair.concrete })
    expect(doc.voids.v.railingFinish.kind).toBe('painted')
    expect(house().past).toHaveLength(7)
  })

  it('edits a railing drawn with the railing tool, not a void’s railing of the same id (v40: its card’s picker was empty)', () => {
    expect(railingToolPart('v').read(house().doc)).toEqual({ kind: 'metal', color: '#6e757d' })
    setPartKind(railingToolPart('v'), 'painted')
    setPartColor(railingToolPart('v'), 'ink')
    const doc = house().doc
    expect(doc.railings.v.finish).toMatchObject({ kind: 'painted', color: 'ink' })
    expect(doc.voids.v.railingFinish).toEqual({ kind: 'metal', color: '#6e757d' })
    expect(railingToolPart('none').read(doc)).toBeUndefined()
  })

  it('offers membrane for flat roofs only', () => {
    expect(roofSlopeKinds('flat')).toContain('membrane')
    expect(roofSlopeKinds('gable')).toEqual(['shingle', 'metal', 'clayTile'])
    expect(roofSlopeKinds('cone')).not.toContain('membrane')
    expect(roofSlopesPart('r', 'gable').kinds).not.toContain('membrane')
    setPartKind(roofSlopesPart('r', 'gable'), 'metal')
    expect(house().doc.roofs.r.slopes).toEqual({ kind: 'metal', color: NATURAL.roof.metal })
  })
})

describe('lower band', () => {
  it('turns on as a 1.0 m brick band on that side only, as one commit', () => {
    expect(setBand('w', 'right', true)).toBe(true)
    expect(house().doc.walls.w.band).toEqual({ right: { height: 1, finish: { kind: 'brick', color: NATURAL.wall.brick } } })
    expect(labels()).toEqual(['Lower band on'])
    expect(setBand('w', 'right', true)).toBe(false)
  })

  it('turns off, dropping band once both sides are gone', () => {
    setBand('w', 'left', true)
    setBand('w', 'right', true)
    setBand('w', 'left', false)
    expect(house().doc.walls.w.band).toEqual({ right: expect.anything() })
    setBand('w', 'right', false)
    expect(house().doc.walls.w.band).toBeUndefined()
    expect(setBand('w', 'right', false)).toBe(false)
  })

  it('steps its height within 0.3..2.0', () => {
    setBand('w', 'left', true)
    stepBand('w', 'left', 1)
    expect(house().doc.walls.w.band?.left?.height).toBe(1.1)
    for (let i = 0; i < 30; i++) stepBand('w', 'left', 1)
    expect(house().doc.walls.w.band?.left?.height).toBe(2)
    expect(stepBand('w', 'left', 1)).toBe(false)
    for (let i = 0; i < 30; i++) stepBand('w', 'left', -1)
    expect(house().doc.walls.w.band?.left?.height).toBe(0.3)
  })

  it('edits only a band that exists', () => {
    expect(setPartKind(wallBandPart('w', 'left'), 'stone')).toBe(false)
    setBand('w', 'left', true)
    expect(setPartKind(wallBandPart('w', 'left'), 'stone')).toBe(true)
    expect(house().doc.walls.w.band?.left?.finish.kind).toBe('stone')
  })
})
describe('the two colours of a finished style (v55 rule 15)', () => {
  /** The stair, the void's railing and the railing of its own, all in White classic. */
  const styled = () => {
    const doc = structuredClone(house().doc)
    doc.stairs.s = styledStair(doc.stairs.s, 'classic')
    doc.voids.v = styledVoid(doc.voids.v, 'classic')
    doc.railings.v = styledRailing(doc.railings.v, 'classic')
    house().load(doc)
  }

  it('a Plain stair or railing has its one part, and choosing its colour picks nothing', () => {
    for (const part of [stairFramePart('s'), railingRailPart('v'), railingToolRailPart('v')]) expect(part.read(house().doc)).toBeUndefined()
    for (const part of [stairPart('s'), railingPart('v'), railingToolPart('v')]) expect(setPartColor(part, 'sage')).toBe(true)
    const { doc } = house()
    expect([doc.stairs.s.picked, doc.voids.v.railingPicked, doc.railings.v.picked]).toEqual([undefined, undefined, undefined])
  })

  it('a stair’s steps and handrail are one part and its frame the other; a hand’s colour stays through the next style', () => {
    styled()
    const before = house().doc.stairs.s
    expect(setPartColor(stairFramePart('s'), 'ink')).toBe(true)
    expect(house().doc.stairs.s).toMatchObject({ finish: before.finish, frame: { kind: 'painted', color: 'ink' } })
    expect(house().doc.stairs.s.picked).toEqual({ ...before.picked, frame: true })
    expect(setPartColor(stairPart('s'), 'sage')).toBe(true)
    expect(house().doc.stairs.s.picked).toEqual({ wood: true, frame: true })
    const next = styledStair(house().doc.stairs.s, 'steelWood')
    expect([next.finish.color, next.frame?.color]).toEqual(['sage', 'ink'])
  })

  it('so are an opening’s railing and one of its own', () => {
    styled()
    setPartColor(railingRailPart('v'), 'sage')
    setPartColor(railingToolRailPart('v'), 'clay')
    setPartColor(railingToolPart('v'), 'ink')
    const { doc } = house()
    expect(doc.voids.v.railingRail?.color).toBe('sage')
    expect(doc.voids.v.railingPicked?.wood).toBe(true)
    expect([doc.railings.v.rail?.color, doc.railings.v.finish.color]).toEqual(['clay', 'ink'])
    expect(doc.railings.v.picked).toEqual({ wood: true, frame: true })
  })
})
