// The ceiling part and the card's finish picker (SPEC v17 rule 5): a read gives the same object every time, or the
// picker re-renders forever (React's cached-snapshot error, from a ceiling with no finish of its own).
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_CEILING_FINISH, roofBeamsPart, roofCeilingPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { DEFAULT_FINISH } from '../../core/finishes'
import { RoofCeilingOptions } from './RoofCeilingOptions'

const rectangle = [
  { x: 0, z: 0 },
  { x: 4, z: 0 },
  { x: 4, z: 3 },
  { x: 0, z: 3 },
]

function docWithRoof(patch: Partial<RoofShape> = {}) {
  const doc = emptyDoc()
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: rectangle,
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.ends(false),
    ...patch,
  }
  return doc
}

/** A server render reads each store's first state, so the current one is poured into it (as WallOptions.test does). */
function html(card: () => React.ReactNode): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const Card = card
  const markup = renderToStaticMarkup(<Card />)
  restore.forEach((undo) => undo())
  return markup
}

describe('the ceiling finish is read the same way every time', () => {
  it('reads the ceiling part twice from one doc to the identical object', () => {
    const doc = docWithRoof({ ceiling: 'flat' })
    const part = roofCeilingPart('r')
    expect(part.read(doc)).toBe(part.read(doc))
    expect(part.read(doc)).toBe(DEFAULT_CEILING_FINISH)
  })

  it('reads the beams part twice to the identical object, and the ceiling once set', () => {
    const doc = docWithRoof({ beams: { spacing: 0.6, size: 0.08, finish: { kind: 'wood', color: 'sand' } } })
    const part = roofBeamsPart('r')
    expect(part.read(doc)).toBe(part.read(doc))
    doc.roofs.r.ceilingFinish = DEFAULT_FINISH.wall('stone')
    const ceiling = roofCeilingPart('r')
    expect(ceiling.read(doc)).toBe(ceiling.read(doc))
  })
})

describe('RoofCeilingOptions', () => {
  beforeEach(() => {
    useHouse.getState().load(docWithRoof({ ceiling: 'flat' }))
    useUI.setState({ selection: { kind: 'roof', id: 'r' } })
  })
  afterEach(() => vi.restoreAllMocks())

  it('renders with the ceiling flat, the ceiling finish row, and no render-loop error', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const markup = html(() => <RoofCeilingOptions roof={useHouse.getState().doc.roofs.r} />)
    expect(markup).toContain('Flat')
    expect(markup).toContain('Plaster')
    expect(errors.mock.calls.map((call) => String(call[0])).filter((m) => /cached|Maximum update depth/.test(m))).toEqual([])
  })
})
