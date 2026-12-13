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
