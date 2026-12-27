// The stair cards (SPEC v12 rules 6–8): Shape, Turn, "Landing after", Width and its warning, Railing; v55: the name of a shape made of landings.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { stairSplitRange } from '../../core/stairs'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { house } from '../voids/testDocs'
import { SelectedStairOptions, STAIR_STEEP, StairOptions } from './StairOptions'
import { editStairGoing, editStairKind } from './stairEdit'
import { STAIR_NARROW, STAIR_REFUSED, STAIR_THROUGH_WALL } from './stairRules'
import { useStairSettings } from './stairSettings'

/** A server render reads each store's first state, so the current one is poured into it for the render (as WallOptions.test does). */
function html(card: 'tool' | 'selected'): string {
  const restore = [useUI, useHouse, useStairSettings].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(card === 'tool' ? <StairOptions /> : <SelectedStairOptions />)
  restore.forEach((undo) => undo())
  return markup
}

const pressed = (markup: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}</button>`).test(markup)

function select(stair: Partial<Stair>) {
  const doc = house()
  doc.stairs.s = { id: 's', levelId: 'ground', at: { x: -2.5, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' }, ...stair }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: { kind: 'stair', id: 's' }, activeLevelId: 'ground' })
}

beforeEach(() => {
  useStairSettings.setState({ width: 1 }, true)
})

describe("a selected stair's card", () => {
  it('an old stair: Straight, no Turn or landing, Railing off', () => {
    select({})
    const markup = html('selected')
    for (const label of ['Straight', 'L', 'U', 'Spiral']) expect(markup).toContain(`>${label}</button>`)
    expect(pressed(markup, 'Straight')).toBe(true)
    expect(markup).not.toContain('Turn')
    expect(markup).not.toContain('Landing after')
    expect(markup).toContain('Railing')
    expect(pressed(markup, 'Off')).toBe(true)
    expect(markup).not.toContain(STAIR_NARROW)
  })

  it('an L: Turn and "Landing after", which shows the default half', () => {
    select({ kind: 'l', turn: 'right', railing: true })
    const markup = html('selected')
    expect(pressed(markup, 'L')).toBe(true)
    expect(pressed(markup, 'Right')).toBe(true)
    // 3.2 m climb: 18 risers, the landing after 9.
    expect(markup).toContain('value="9 steps"')
    expect(pressed(markup, 'On')).toBe(true)
  })

  it('a spiral: Turn but no landing', () => {
    select({ kind: 'spiral' })
    const markup = html('selected')
    expect(pressed(markup, 'Left')).toBe(true)
    expect(markup).not.toContain('Landing after')
  })

  it('warns under Width below 0.9 m', () => {
    select({ width: 0.85 })
    expect(html('selected')).toContain(STAIR_NARROW)
  })
})

describe('a stair with landings of its own (v55)', () => {
  it('shows the name of its shape and no fields for it; the rest stays', () => {
    select({ bends: [{ steps: 5, turn: 'left' }, { steps: 6, turn: 'right' }], handrail: 'auto' })
    const markup = html('selected')
    expect(markup).toContain('2 landings')
    for (const gone of ['Spiral', '>Turn<', 'Landing after']) expect(markup).not.toContain(gone)
    for (const kept of ['Going', 'Climb', 'Width', 'Railing', 'Handrail']) expect(markup).toContain(`>${kept}<`)
    expect(pressed(markup, 'By itself')).toBe(true)
  })

  it('one pulled straight again has the shapes to choose from, as any straight stair', () => {
    select({ bends: [] })
    expect(pressed(html('selected'), 'Straight')).toBe(true)
    // With no room round it to be in the spiral's way.
    const doc = emptyDoc()
    doc.stairs.s = useHouse.getState().doc.stairs.s
    useHouse.getState().load(doc)
    editStairKind('s', 'spiral')
    expect(useHouse.getState().doc.stairs.s.kind).toBe('spiral')
  })

  it('says why a stair that no longer fits cannot stand (rule 34)', () => {
    select({})
    expect(html('selected')).not.toContain(STAIR_THROUGH_WALL)
    useHouse.getState().commit('Wall', (draft) => {
      draft.walls.w = { id: 'w', levelId: 'ground', a: { x: 0, z: -2 }, b: { x: 0, z: 2 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
    })
    expect(html('selected')).toContain(`<p class="stair-warning" role="alert">${STAIR_THROUGH_WALL}</p>`)
  })
})

describe("the stair tool's card", () => {
  it('has the width and the going, and no shape: that is the last stair\'s', () => {
    useHouse.getState().load(house())
    useUI.setState({ tool: 'stair', activeLevelId: 'ground', selection: null })
    useStairSettings.setState({ kind: 'u', width: 0.7 })
    const markup = html('tool')
    for (const gone of ['Shape', 'Turn', 'Landing after']) expect(markup).not.toContain(`>${gone}<`)
    for (const kept of ['Going', 'Width']) expect(markup).toContain(`>${kept}<`)
    expect(markup).toContain(STAIR_NARROW)
  })
})

describe('the Climb field stops at the room to the floor above (v14 rule 22)', () => {
  it('cannot go past the floor above: the stair already climbs to it, so "Larger" is off', () => {
    const doc = emptyDoc()
    doc.levels.push({ id: 'up', height: 3 })
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: -2.5, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', selection: { kind: 'stair', id: 's' }, activeLevelId: 'ground' })
    const markup = html('selected')
    expect(markup).toContain('aria-label="Climb"')
    expect(/aria-label="Larger climb"[^>]*disabled/.test(markup)).toBe(true)
  })

  it('on the top level the room is no stop: "Larger" is still on at the same climb', () => {
    const doc = emptyDoc()
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: -2.5, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', selection: { kind: 'stair', id: 's' }, activeLevelId: 'ground' })
    expect(/aria-label="Larger climb"[^>]*disabled/.test(html('selected'))).toBe(false)
  })
})

/** v25 (SPEC V23): the Going field and its readout, the steep warning, and the foot and top warnings on the card. */
describe('the Going field (SPEC V23)', () => {
  it('shows 28 cm with its steps on a straight stair, and the warning only under 25 cm', () => {
    select({})
    const markup = html('selected')
    expect(markup).toContain('value="28 cm"')
    // 3.2 m climb at 28 cm: 18 risers of 17.8 cm.
    expect(markup).toContain('18 steps of 17.8 cm')
    expect(markup).not.toContain(STAIR_STEEP)
  })

  it('reads a 23 cm going with the steps it makes, and warns it is steep', () => {
    select({ going: 0.23 })
    const markup = html('selected')
    expect(markup).toContain('value="23 cm"')
    expect(markup).toContain('16 steps of 20.0 cm')
    expect(markup).toContain(STAIR_STEEP)
  })

  it('is hidden for a spiral, which ignores the going', () => {
    select({ kind: 'spiral', going: 0.23 })
    expect(html('selected')).not.toContain('>Going<')
  })

  it('is on the tool card for a straight, L or U stair, and the tool card warns too', () => {
    useHouse.getState().load(house())
    useUI.setState({ tool: 'stair', activeLevelId: 'ground', selection: null })
    expect(html('tool')).toContain('value="28 cm"')
    useStairSettings.setState({ going: 0.23 })
    expect(html('tool')).toContain(STAIR_STEEP)
    useStairSettings.setState({ kind: 'spiral' })
    expect(html('tool')).not.toContain('>Going<')
  })

  it('makes "Landing after" follow the going: its top is the split range at that going', () => {
    // The range follows the going: at 0.23 m the top of "Landing after" is the range's max for a 3.2 m climb, not the 28 cm one.
    const range = stairSplitRange(3.2, 0.23)
    select({ kind: 'l', turn: 'right', railing: true, going: 0.23, split: range.max })
    expect(/aria-label="Larger landing after"[^>]*disabled/.test(html('selected'))).toBe(true)
  })

  it('one "Edit stair" commit sets the going, and 28 cm leaves the field out again', () => {
    select({})
    editStairGoing('s', 0.23)
    expect(useHouse.getState().doc.stairs.s.going).toBe(0.23)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Edit stair'])
    editStairGoing('s', 0.28)
    expect('going' in useHouse.getState().doc.stairs.s).toBe(false)
  })

  it('refuses a going that would make the stair cross a wall, and says so', () => {
    const doc = house()
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: -2.5, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    // A wall across the way at x 2.6: a 0.30 m going climbs 19 risers to 5.4 m, out past it.
    doc.walls.w = { id: 'w', levelId: 'ground', a: { x: 2.6, z: -2 }, b: { x: 2.6, z: 2 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', selection: { kind: 'stair', id: 's' }, activeLevelId: 'ground', toasts: [] })
    editStairGoing('s', 0.3)
    expect(useHouse.getState().doc.stairs.s.going).toBeUndefined()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toContain(STAIR_REFUSED)
  })
})

describe('the end warnings on the selected card (SPEC V15)', () => {
  it('lists a wall 0.42 m from the foot under the width, as a warning', () => {
    const doc = emptyDoc()
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
    // A wall across x at -0.495 (0.15 m thick): its face nearer the foot is 0.42 m out.
    doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -0.495, z: -2 }, b: { x: -0.495, z: 2 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', selection: { kind: 'stair', id: 's' }, activeLevelId: 'ground' })
    const markup = html('selected')
    expect(markup).toContain('<p class="stair-warning" role="alert">Tight at the foot: 0.42 m clear (0.6 m is comfortable)</p>')
  })
})
