// The stair cards (SPEC v12 rules 6–8): Shape, Turn, "Landing after", Width and its warning, Railing.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { house } from '../voids/testDocs'
import { SelectedStairOptions, StairOptions } from './StairOptions'
import { STAIR_NARROW } from './stairRules'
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
  useStairSettings.setState({ width: 1, kind: 'straight', turn: 'left', split: undefined })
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

describe("the stair tool's card", () => {
  it('sets the next shape, with Turn and "Landing after" for a U', () => {
    useHouse.getState().load(house())
    useUI.setState({ tool: 'stair', activeLevelId: 'ground', selection: null })
    expect(html('tool')).not.toContain('Turn')
    useStairSettings.setState({ kind: 'u', width: 0.7 })
    const markup = html('tool')
    expect(pressed(markup, 'U')).toBe(true)
    expect(markup).toContain('Turn')
    expect(markup).toContain('Landing after')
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
