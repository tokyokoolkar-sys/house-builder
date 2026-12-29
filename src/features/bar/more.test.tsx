// v55 (SPEC v55 rules 44 and 45): the bar's colours and what More has: whatever a card could set before v55 can still be set.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Railing, Selection, Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { selectFollower } from '../follow/followEdit'
import { screenFacade } from '../railings/screen/screenFace'
import { editStairGoing } from '../stairs/stairEdit'
import { STAIR_NARROW, STAIR_REFUSED } from '../stairs/stairRules'
import { pressEscape, setMenu, setMore, setWide, toggleChange, useBar } from './barStore'
import { coloursOf } from './colours'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { STAIR_STEEP } from './StairMore'
import { barHouse, FOLLOWING, followedHouse, markup, names, open } from './testBar'
import { WidePanel } from './WidePanel'

const stair: Selection = { kind: 'stair', id: 's' }
const railing: Selection = { kind: 'railing', id: 'r' }
const hole: Selection = { kind: 'void', id: 'v' }

function more(doc: HouseDoc, ...selected: Selection[]): string {
  open(doc, ...selected)
  setMore(true)
  return markup(<More />)
}
const ofStair = (change: Partial<Stair> = {}) => more(barHouse({ stair: change }), stair)
const ofRailing = (change: Partial<Railing> = {}) => more(barHouse({ railing: change }), railing)
const pressed = (html: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}</button>`).test(html)
const labels = (html: string) => [...html.matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)
const KEEP = ['Repeat', 'Save as part', 'Add to selection']

describe('More of a stair', () => {
  it('has its three numbers with its steps, its railing upstairs, and Repeat, Save as part and Add', () => {
    const html = ofStair()
    expect(labels(html)).toEqual(['Width', 'Climb', 'Step depth', 'Railing upstairs'])
    // 3.2 m climb at 28 cm: 18 risers of 17.8 cm.
    for (const value of ['1.00 m', '3.20 m', '28 cm']) expect(html).toContain(`value="${value}"`)
    expect(html).toContain('18 steps of 17.8 cm')
    // A stair saved before v12 has no railing until it is put on here.
    expect(pressed(html, 'Off')).toBe(true)
    expect(names(html)).toEqual(expect.arrayContaining(KEEP))
    for (const warning of [STAIR_STEEP, STAIR_NARROW]) expect(html).not.toContain(warning)
  })

  it('has none of what the arrows and the pictures do now, for an old L with its landing either', () => {
    for (const change of [{}, { kind: 'l', turn: 'right', split: 5 }, { bends: [{ steps: 5, turn: 'left' }] }] satisfies Partial<Stair>[]) {
      for (const gone of ['Shape', 'Turns', 'Landing after']) expect(labels(ofStair(change))).not.toContain(gone)
    }
  })

  it('of a spiral: the way it turns, and no step depth, which it ignores', () => {
    const html = ofStair({ kind: 'spiral', going: 0.23 })
    expect(labels(html)).toEqual(['Width', 'Climb', 'Turns', 'Railing upstairs'])
    expect(pressed(html, 'Left')).toBe(true)
  })

  it('warns of a narrow one, a steep one and a wall close to its foot', () => {
    expect(ofStair({ width: 0.85 })).toContain(STAIR_NARROW)
    const steep = ofStair({ going: 0.23 })
    expect(steep).toContain('16 steps of 20.0 cm')
    expect(steep).toContain(STAIR_STEEP)
    const doc = emptyDoc()
    doc.stairs.s = { id: 's', levelId: doc.levels[0].id, at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
    // A wall across x at -0.495 (0.15 m thick): its face nearer the foot is 0.42 m out.
    doc.walls.w = { id: 'w', levelId: doc.levels[0].id, a: { x: -0.495, z: -2 }, b: { x: -0.495, z: 2 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
    expect(more(doc, stair)).toContain('Tight at the foot: 0.42 m clear (0.6 m is comfortable)')
  })

  // The card stands on its lower edge: under the numbers a warning that went would move the + away from the pointer.
  it('its warnings stand over its numbers, so a press on + is never followed by one on something else', () => {
    const html = ofStair({ width: 0.85, going: 0.23 })
    for (const warning of [STAIR_NARROW, STAIR_STEEP]) {
      expect(html).toContain(warning)
      expect(html.indexOf(warning)).toBeLessThan(html.indexOf('<legend>Width</legend>'))
    }
  })

  it('its step depth is one step to undo; 28 cm leaves the field out again; one that would cross a wall is refused', () => {
    open(barHouse(), stair)
    editStairGoing('s', 0.23)
    expect(useHouse.getState().doc.stairs.s.going).toBe(0.23)
    expect(useHouse.getState().past.map(({ label }) => label)).toEqual(['Edit stair'])
    editStairGoing('s', 0.28)
    expect(useHouse.getState().doc.stairs.s).not.toHaveProperty('going')
    // A wall across the way 5.1 m on: at 0.30 m it climbs 19 risers to 5.4 m, out past it.
    useHouse.getState().commit('Wall', (draft) => {
      draft.walls.w = { id: 'w', levelId: draft.levels[0].id, a: { x: 1.1, z: -6 }, b: { x: 1.1, z: -2 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
    })
    editStairGoing('s', 0.3)
    expect(useHouse.getState().doc.stairs.s).not.toHaveProperty('going')
    expect(useUI.getState().toasts.map(({ message }) => message)).toContain(STAIR_REFUSED)
  })

  it('its climb stops at the floor above; on the top level it does not (v14 rule 22)', () => {
    const larger = (doc: HouseDoc) => /aria-label="Larger climb"[^>]*disabled/.test(more(doc, stair))
    expect(larger(barHouse())).toBe(true)
    const doc = barHouse()
    doc.levels.pop()
    delete doc.voids.v
    expect(larger(doc)).toBe(false)
  })
})

describe('More of a railing and of an opening', () => {
  it('of bars: the height, with no glass, no pattern and nothing it follows', () => {
    const html = ofRailing()
    expect(labels(html)).toEqual(['Height'])
    expect(html).toContain('value="1.00 m"')
    expect(names(html)).toEqual(expect.arrayContaining(KEEP))
  })

  it('of glass: its pattern, tint and frost, and never a thickness', () => {
    const html = ofRailing({ kind: 'glass' })
    expect(labels(html)).toEqual(['Height', 'Pattern', 'Tint', 'Frosted'])
    expect(html).not.toContain('Thickness')
  })

  it('of a screen: its height up to 6 m and a line that opens its pattern in the wide panel, with no glass (SPEC v36 rule 14, v57 rule 21)', () => {
    const html = ofRailing({ kind: 'screen', height: 6, facade: screenFacade() })
    expect(html).toContain('value="6.00 m"')
    expect(html).toMatch(/aria-label="Larger height"[^>]*disabled/)
    expect(html).toMatch(/aria-label="Pattern: Slats" aria-expanded="false"/)
    for (const text of ['Edit cell', 'Gap', 'At openings', 'Frosted']) expect(html).not.toContain(text)
    setWide('pattern')
    const wide = markup(<WidePanel />)
    for (const text of ['aria-label="Pattern: Slats"', 'Edit cell', 'Add rule']) expect(wide).toContain(text)
    for (const text of ['Gap', 'At openings', 'Frosted']) expect(wide).not.toContain(text)
    // One thing at a time by Esc, the panel before the card it was opened from.
    expect([pressEscape(false), useBar.getState().wide, useBar.getState().more]).toEqual([true, null, true])
    ofRailing()
    setWide('pattern')
    expect(markup(<WidePanel />)).not.toContain('Edit cell')
  })

  it('of what follows a floor, selected together: what it follows, and no height, which is its source’s', () => {
    open(followedHouse())
    selectFollower('F')
    expect(useUI.getState().selected).toHaveLength(FOLLOWING.length)
    setMore(true)
    const html = markup(<More />)
    expect(labels(html)[0]).toBe('Follows: Floor')
    expect(names(html)).toEqual(expect.arrayContaining(['Select source', 'Unlink', ...KEEP]))
    expect(labels(html)).not.toContain('Height')
  })

  it('of an opening: what any thing has', () => {
    const html = more(barHouse(), hole)
    expect(labels(html)).toEqual([])
    expect(names(html)).toEqual(['Close', ...KEEP])
  })
})

describe('the colours (rule 44)', () => {
  const of = (doc: HouseDoc, { kind, id }: Selection) => coloursOf(doc, { kind: kind as 'stair' | 'railing' | 'void', id }, {}).map(({ label }) => label)

  it('are two in a style and one in Plain', () => {
    expect(of(barHouse(), stair)).toEqual(['Stair'])
    expect(of(barHouse({ stair: { kind: 'spiral' } }), stair)).toEqual(['Stair'])
    expect(of(barHouse({ stair: { style: 'glass' } }), stair)).toEqual(['Steps and handrail', 'Frame'])
    expect(of(barHouse(), railing)).toEqual(['Railing'])
    expect(of(barHouse({ railing: { style: 'classic' } }), railing)).toEqual(['Handrail', 'Frame'])
    expect(of(barHouse(), hole)).toEqual(['Railing'])
    expect(of(barHouse({ hole: { railingStyle: 'glass' } }), hole)).toEqual(['Handrail', 'Frame'])
  })

  it('are none for a screen, nor for an opening without a railing', () => {
    expect(of(barHouse({ railing: { kind: 'screen', facade: screenFacade() } }), railing)).toEqual([])
    expect(of(barHouse({ hole: { railing: false } }), hole)).toEqual([])
  })

  it('a swatch opens the picker of finish, colour and texture for that part alone', () => {
    open(barHouse({ stair: { style: 'glass' } }), stair)
    setMenu('frame')
    const html = markup(<SelectionBar />)
    expect(names(html)).toEqual(expect.arrayContaining(['Colour: Steps and handrail', 'Colour: Frame', 'More']))
    expect(html).toMatch(/role="dialog" aria-label="Colour: Frame"/)
    expect(labels(html)).toEqual(['Finish', 'Colour', 'Texture'])
  })
})

describe('what closes More', () => {
  it('Esc does before the strip, another thing selected and another tool do too', () => {
    open(barHouse(), stair)
    toggleChange('stair')
    setMore(true)
    expect(pressEscape(false)).toBe(true)
    expect([useBar.getState().more, useBar.getState().strip !== null]).toEqual([false, true])
    setMore(true)
    useUI.getState().setSelection(railing)
    expect(useBar.getState().more).toBe(false)
    setMore(true)
    useUI.getState().setTool('wall')
    expect(useBar.getState().more).toBe(false)
  })

  it('it is there only while its thing is', () => {
    expect(ofStair()).toContain('More of this stair')
    useHouse.getState().deleteSelection()
    expect(markup(<More />)).toBe('')
  })
})
