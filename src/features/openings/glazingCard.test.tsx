// v25 rule V9: the Sliding | Fixed group on the selected opening's card, and the commit behind it.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { editOpeningGlazing } from './edit'
import { SelectedOpeningOptions } from './OpeningOptions'

/** A 6 m wall with one opening in its middle, from the window preset with the patch on top. */
function house(patch: Partial<Opening> = {}): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: -3, z: 0 },
    b: { x: 3, z: 0 },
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
    ...patch,
  }
  return doc
}

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(component: ReactElement): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(component)
  restore.forEach((undo) => undo())
  return markup
}

const pressed = (markup: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}</button>`).test(markup)
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const glazing = () => useHouse.getState().doc.openings.x.glazing

function open(doc: HouseDoc) {
  useHouse.getState().load(doc)
  useUI.getState().setSelection({ kind: 'opening', id: 'x' })
}

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: true, viewing: null, selection: null, selected: [], toasts: [] })
})

describe('the Opens group on a low glass opening (SPEC V9)', () => {
  it('shows Sliding and Fixed for glass whose sill is at most a step up', () => {
    open(house({ fill: 'glass', sill: 0.3 }))
    const markup = html(<SelectedOpeningOptions />)
    expect(markup).toContain('>Opens<')
    expect(markup).toContain('>Sliding</button>')
    expect(markup).toContain('>Fixed</button>')
  })

  it('is not shown for glass higher than a step, nor for a door', () => {
    open(house({ fill: 'glass', sill: 0.9 }))
    expect(html(<SelectedOpeningOptions />)).not.toContain('>Opens<')
    open(house({ fill: 'door', sill: 0, height: 2.1 }))
    expect(html(<SelectedOpeningOptions />)).not.toContain('>Opens<')
  })

  it('highlights Fixed for block glass with no glazing set, and Sliding for plain glass', () => {
    open(house({ fill: 'glass', sill: 0, glass: { pattern: 'blocks', size: 0.03, tint: 'clear', roughness: 0, block: { w: 0.235, h: 0.05, joint: 0.006 } } }))
    const blocks = html(<SelectedOpeningOptions />)
    expect(pressed(blocks, 'Fixed')).toBe(true)
    expect(pressed(blocks, 'Sliding')).toBe(false)

    open(house({ fill: 'glass', sill: 0, glass: { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 } }))
    const plain = html(<SelectedOpeningOptions />)
    expect(pressed(plain, 'Sliding')).toBe(true)
    expect(pressed(plain, 'Fixed')).toBe(false)
  })

  it('follows an explicit glazing over the pattern', () => {
    open(house({ fill: 'glass', sill: 0, glazing: 'fixed' }))
    expect(pressed(html(<SelectedOpeningOptions />), 'Fixed')).toBe(true)
  })
})

describe('editOpeningGlazing (SPEC V9)', () => {
  it('stores the value that differs from the default, as one "Edit opening" commit', () => {
    open(house({ fill: 'glass', sill: 0, glass: { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 } }))
    editOpeningGlazing('x', 'fixed')
    expect(glazing()).toBe('fixed')
    expect(labels()).toEqual(['Edit opening'])
  })

  it('deletes the field when the choice is the default: sliding for plain glass', () => {
    open(house({ fill: 'glass', sill: 0, glazing: 'fixed', glass: { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 } }))
    editOpeningGlazing('x', 'sliding')
    expect('glazing' in useHouse.getState().doc.openings.x).toBe(false)
    expect(labels()).toEqual(['Edit opening'])
  })

  it('deletes the field when the choice is the default: fixed for block glass', () => {
    const blocks = { pattern: 'blocks' as const, size: 0.03, tint: 'clear' as const, roughness: 0, block: { w: 0.235, h: 0.05, joint: 0.006 } }
    open(house({ fill: 'glass', sill: 0, glazing: 'sliding', glass: blocks }))
    editOpeningGlazing('x', 'fixed')
    expect('glazing' in useHouse.getState().doc.openings.x).toBe(false)
  })

  it('commits nothing when the card already shows the choice', () => {
    open(house({ fill: 'glass', sill: 0, glass: { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 } }))
    editOpeningGlazing('x', 'sliding')
    expect(labels()).toEqual([])
  })

  it('is one undo step each way', () => {
    open(house({ fill: 'glass', sill: 0, glass: { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 } }))
    editOpeningGlazing('x', 'fixed')
    useHouse.getState().undo()
    expect(glazing()).toBeUndefined()
    expect(labels()).toEqual([])
  })
})
