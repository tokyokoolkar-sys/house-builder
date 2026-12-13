// v21 rule U1 and U2: one commit per glass change, and undo gives the glass back (SPEC v21 21d).
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_GLASS, OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Glass } from '../../core/types'
import { useUI } from '../../core/ui'
import { editOpeningGlass } from '../openings/edit'
import { editRailing, editRailingGlass } from '../railings/railingEdit'
import { railingOf } from '../railings/railingPlace'
import { glassOfItem } from './glassModel'

const ribs: Glass = { pattern: 'ribs', size: 0.08, tint: 'bronze', roughness: 0.4 }
const labels = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 6, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'w',
    offset: 3,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
  }
  doc.railings.r = railingOf('r', 'ground', [{ x: 0, z: 0 }, { x: 2, z: 0 }], 'glass', 0)
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
})

describe('the glass of an opening', () => {
  it('is the default until it is set, and a change is one commit labelled Glass', () => {
    expect(glassOfItem(useHouse.getState().doc.openings.x)).toEqual(DEFAULT_GLASS)
    editOpeningGlass('x', ribs)
    expect(useHouse.getState().doc.openings.x.glass).toEqual(ribs)
    expect(labels()).toEqual(['Glass'])
  })

  it('makes no commit for the glass it already has', () => {
    editOpeningGlass('x', { ...DEFAULT_GLASS })
    expect(labels()).toEqual([])
  })

  it('undo gives back the glass it had', () => {
    editOpeningGlass('x', ribs)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.openings.x.glass).toBeUndefined()
    expect(glassOfItem(useHouse.getState().doc.openings.x)).toEqual(DEFAULT_GLASS)
  })
})

describe('the glass of a railing', () => {
  it('is one commit labelled Glass, and undo gives back the old glass', () => {
    editRailingGlass('r', ribs)
    expect(useHouse.getState().doc.railings.r.glass).toEqual(ribs)
    expect(labels()).toEqual(['Glass'])
    useHouse.getState().undo()
    expect(glassOfItem(useHouse.getState().doc.railings.r)).toEqual(DEFAULT_GLASS)
  })

  it('stays when the kind changes away and back', () => {
    editRailingGlass('r', ribs)
    editRailing('r', { kind: 'bars' })
    editRailing('r', { kind: 'glass' })
    expect(useHouse.getState().doc.railings.r.glass).toEqual(ribs)
  })
})

describe('the block of a glass (SPEC v24 G2)', () => {
  const blocks: Glass = { pattern: 'blocks', size: 0.05, tint: 'clear', roughness: 0.2 }
  const rect = (w: number) => ({ ...blocks, block: { w, h: 0.05, joint: 0.006 } })

  it('an opening: Rectangular commits its block, a width of 235 mm commits 0.235, Square removes it', () => {
    editOpeningGlass('x', rect(0.05))
    expect(useHouse.getState().doc.openings.x.glass?.block).toEqual({ w: 0.05, h: 0.05, joint: 0.006 })
    editOpeningGlass('x', rect(0.235))
    expect(useHouse.getState().doc.openings.x.glass?.block?.w).toBe(0.235)
    editOpeningGlass('x', { ...blocks })
    expect(useHouse.getState().doc.openings.x.glass?.block).toBeUndefined()
    expect(labels()).toEqual(['Glass', 'Glass', 'Glass'])
  })

  it('an opening: the same block is no commit', () => {
    editOpeningGlass('x', rect(0.235))
    const before = labels().length
    editOpeningGlass('x', rect(0.235))
    expect(labels().length).toBe(before)
  })

  it('a railing: Rectangular commits its block, a width of 235 mm commits 0.235, Square removes it', () => {
    editRailingGlass('r', rect(0.05))
    expect(useHouse.getState().doc.railings.r.glass?.block).toEqual({ w: 0.05, h: 0.05, joint: 0.006 })
    editRailingGlass('r', rect(0.235))
    expect(useHouse.getState().doc.railings.r.glass?.block?.w).toBe(0.235)
    editRailingGlass('r', { ...blocks })
    expect(useHouse.getState().doc.railings.r.glass?.block).toBeUndefined()
    expect(labels()).toEqual(['Glass', 'Glass', 'Glass'])
  })

  it('a railing: the same block is no commit', () => {
    editRailingGlass('r', rect(0.235))
    const before = labels().length
    editRailingGlass('r', rect(0.235))
    expect(labels().length).toBe(before)
  })
})
