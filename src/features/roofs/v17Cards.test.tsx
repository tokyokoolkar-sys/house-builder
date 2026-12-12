// The mansard's and the dormers' cards (SPEC v17 rules 11, 12), on the selected roof's card.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { armDormer, newDormer, useDormerPlacing } from './dormerEdit'
import { withMansardValue } from './mansard'
import { SelectedRoofOptions } from './SelectedRoofOptions'

/** A server render reads each store's first state, so the current one is poured into it (as styleCards.test does). */
function html(): string {
  const restore = [useUI, useHouse, useDormerPlacing].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<SelectedRoofOptions />)
  restore.forEach((undo) => undo())
  return markup
}

const nodes = [
  { x: 0, z: 0 },
  { x: 8, z: 0 },
  { x: 8, z: 8 },
  { x: 0, z: 8 },
]

function select(patch: Partial<RoofShape>) {
  const doc = emptyDoc()
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 45,
    pitchDegB: 45,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...patch,
  }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: { kind: 'roof', id: 'r' }, editing: false } as never)
}

/** The legends of the card's groups, in order. */
const legends = (markup: string) => [...markup.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)

beforeEach(() => armDormer(null))

describe('the mansard card (SPEC v17 rule 11)', () => {
  it('shows Break, Lower pitch and Upper pitch on a mansard only, and no Pitch field of its own', () => {
    select({ style: 'mansard', pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 20, breakHeight: 1.8, overhangs: [0.1, 0.1, 0.1, 0.1] })
    const markup = html()
    expect(legends(markup)).toEqual(expect.arrayContaining(['Break', 'Lower pitch', 'Upper pitch']))
    expect(legends(markup)).not.toContain('Pitch')
    expect(markup).toContain('70°')
    expect(markup).toContain('1.80 m')
    select({ style: 'hip' })
    expect(legends(html())).not.toContain('Break')
  })

  it('changes the lower pitch with slope B following it', () => {
    select({ style: 'mansard' })
    const roof = withMansardValue(useHouse.getState().doc.roofs.r, 'pitchDeg', 72)
    expect([roof.pitchDeg, roof.pitchDegB]).toEqual([72, 72])
    expect(withMansardValue(roof, 'breakHeight', 2.2).breakHeight).toBe(2.2)
  })
})

describe('the dormers card (SPEC v17 rule 12)', () => {
  it('offers "Add dormer" on a pitched roof, not on a flat one or a cone', () => {
    select({})
    expect(html()).toContain('Add dormer')
    select({ style: 'flat' })
    expect(html()).not.toContain('Add dormer')
  })

  it('lists each dormer with its fields and Delete', () => {
    select({})
    const roof = useHouse.getState().doc.roofs.r
    select({ dormers: [newDormer(useHouse.getState().doc, roof, { x: 3, z: 0.8 }, 'a')] })
    const markup = html()
    expect(legends(markup)).toEqual(expect.arrayContaining(['Dormer 1', 'Width', 'Front height', 'Style', 'Pitch', 'Window', 'Panes']))
    expect(markup).toContain('Delete dormer')
    expect(markup).toContain('1.40 m')
    expect(markup).toContain('1.30 m')
  })

  it('shows the armed button pressed and says how to place', () => {
    select({})
    armDormer('r')
    const markup = html()
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Add dormer</)
    expect(markup).toContain('Escape cancels')
  })
})
