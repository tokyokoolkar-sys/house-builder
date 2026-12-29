import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { PATTERN_COPIES_MAX, PATTERN_CUT_MAX } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { FacadePattern } from '../../../core/types'
import { addOpening, docWith } from '../../walls/testDocs'
import { setFacadeKind, setFacadePreset } from '../facadeEdit'
import { FacadeHintLines, FacadePicker, PatternCard } from './PatternCard'
import { countsText, countWarnings, patternCounts, thousands, wallPatternFace } from './patternFace'

const wall = () => useHouse.getState().doc.walls.w

/** A server render sees each store's first state: the store's state as it is now is lent to it for the render. */
function markup(element: ReactElement): string {
  const first = useHouse.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useHouse.getState())
  try {
    return renderToStaticMarkup(element)
  } finally {
    Object.assign(first, saved)
  }
}

beforeEach(() => {
  // A 4 m wall, the ground level's 3 m high, facing north on its left (a → b runs +x).
  useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
})

describe('the facade picker (SPEC v36 rule 10)', () => {
  // v57 (SPEC v57 rule 21): what it can be is one press away, with no "None" to open first.
  it('shows the choices themselves while the side has none', () => {
    const html = markup(<FacadePicker host={{ kind: 'wall', wallId: 'w', side: 'left' }} label="Pattern" />)
    expect(html).not.toContain('aria-expanded')
    for (const name of ['Hit-and-miss', 'Fins', 'Boards']) expect(html).toContain(`>${name}<`)
  })

  it('shows the side\'s choice, closed', () => {
    setFacadePreset('w', 'left', 'Hit-and-miss')
    const html = markup(<FacadePicker host={{ kind: 'wall', wallId: 'w', side: 'left' }} label="Pattern" />)
    expect(html).toContain('aria-label="Pattern: Hit-and-miss"')
    expect(html).toContain('Brick')
    expect(html).toContain('aria-expanded="false"')
    setFacadeKind('w', 'left', 'boards')
    expect(markup(<FacadePicker host={{ kind: 'wall', wallId: 'w', side: 'left' }} label="Facade" />)).toContain('aria-label="Facade: Boards"')
  })
})

describe('the pattern card (SPEC v36 rule 11)', () => {
  it('a pattern layer shows Edit cell, every layout row, the rule stack and its counts', () => {
    setFacadePreset('w', 'left', 'Wave')
    const html = markup(<PatternCard host={{ kind: 'wall', wallId: 'w', side: 'left' }} />)
    for (const text of ['Edit cell', 'Fixed size', 'Stretch to fit', 'Count', 'Joints', 'Row offset', 'Column offset', 'At openings', 'Whole face', 'Gap', 'Add rule']) {
      expect(html).toContain(text)
    }
    expect(html).toContain('740 copies')
    expect(html).toContain('aria-label="Rule 1 property"')
    expect(html).toContain('aria-label="Rule 2 ease"')
    expect(html).not.toContain('Straight walls only')
  })

  it('v38 (SPEC v38 rule 10): a curved wall’s card works as a straight one’s, its copies counted along the face', () => {
    setFacadePreset('w', 'left', 'Stack')
    useHouse.getState().commit('Bend', (draft) => void (draft.walls.w.bulge = 0.5))
    const html = markup(<PatternCard host={{ kind: 'wall', wallId: 'w', side: 'left' }} />)
    expect(html).not.toContain('Straight walls only')
    expect(html).not.toMatch(/<fieldset class="pc-body" disabled/)
    expect(html).toContain('copies')
  })

  it('v38 (rule 8): a face curving too tightly to carry a pattern says so and counts nothing', () => {
    setFacadePreset('w', 'right', 'Stack')
    // A half circle on a 4 m chord: radius 2 m, so a 4.1 m thick wall's inside face passes its centre.
    useHouse.getState().commit('Bend', (draft) => {
      draft.walls.w.bulge = 2
      draft.walls.w.thickness = 4.1
    })
    const html = markup(<PatternCard host={{ kind: 'wall', wallId: 'w', side: 'right' }} />)
    expect(html).toContain('This face curves too tightly to carry a pattern')
    expect(html).not.toContain('copies')
  })

  it("names the face's direction and a shade hint", () => {
    setFacadePreset('w', 'right', 'Fins')
    // The right face of a → b along +x looks plan +z: south with north up the plan, the sun side at latitude 35.
    const html = markup(<FacadeHintLines host={{ kind: 'wall', wallId: 'w', side: 'right' }} />)
    expect(html).toContain('Faces S')
    expect(html).toContain('Sun side: horizontal shading suits')
  })
})

describe('the counts line (SPEC v36 rules 3 and 7)', () => {
  it("measures the face from the wall's bottom, with its openings", () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'o', 'w', 2, 'door')
    const face = wallPatternFace(doc, doc.walls.w, 'left', 0)
    expect(face.length).toBe(4)
    expect(face.height).toBeGreaterThan(2)
    const door = doc.openings.o
    expect(face.openings).toEqual([{ x0: 2 - door.width / 2, x1: 2 + door.width / 2, y0: door.sill, y1: door.sill + door.height }])
  })

  it('says copies, cut copies, and the two limits', () => {
    expect(thousands(20000)).toBe('20 000')
    expect(countsText({ copies: 1020, clipped: 0, stopped: false })).toBe('1 020 copies')
    expect(countsText({ copies: 1, clipped: 1, stopped: false })).toBe('1 copy · 1 cut')
    expect(countWarnings({ copies: PATTERN_COPIES_MAX, clipped: PATTERN_CUT_MAX + 1, stopped: true })).toEqual(['Stopped at 20 000 copies', 'Only 2 000 cut copies are drawn'])
  })

  it('a pattern too fine for its face stops at 20 000 copies', () => {
    setFacadePreset('w', 'left', 'Stack')
    const fine: FacadePattern = { ...wall().facade!.left!.pattern!, fit: 'fixed', cell: { w: 0.02, h: 0.02, d: 0.01, parts: [] } }
    const counts = patternCounts(fine, { length: 40, height: 12, openings: [] })
    expect(counts).toMatchObject({ copies: PATTERN_COPIES_MAX, stopped: true })
  })
})
