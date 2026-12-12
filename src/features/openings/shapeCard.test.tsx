// v16: Shape, Rise and Diameter on the opening card (SPEC v16 rule 5).
import { archRise } from '../../core/openingShape'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { editOpening, placedOf } from './edit'
import { SelectedOpeningOptions } from './OpeningOptions'
import { resized } from './resize'
import { cardPatch, DOORS_ARE_RECT_OR_ARCH } from './spec'

/** A 6 m wall with window `x` in its middle. */
function house(patch: Partial<OpeningSpec> = {}): HouseDoc {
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
    width: 1.2,
    height: 1.6,
    sill: 0.8,
    ...patch,
  }
  return doc
}

const opening = () => useHouse.getState().doc.openings.x
const labels = () => useHouse.getState().past.map((entry) => entry.label)
/** The card's edit, as a click on it makes it: the toast it shows, then the commit. */
function cardEdit(patch: Partial<OpeningSpec>) {
  const asked = cardPatch(placedOf(opening()).spec, patch)
  if (asked.toast) useUI.getState().toast(asked.toast)
  editOpening('x', asked.spec)
}

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<SelectedOpeningOptions />)
  restore.forEach((undo) => undo())
  return markup
}

function load(doc: HouseDoc) {
  useHouse.getState().load(doc)
  useUI.getState().setSelection({ kind: 'opening', id: 'x' })
}

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: true, viewing: null, selection: null, selected: [], toasts: [] })
})

describe('the Shape group', () => {
  it('shows Rect, Arch and Round for every fill, and Rise only for an arch', () => {
    for (const fill of ['none', 'glass', 'door'] as const) {
      load(house(fill === 'door' ? { fill, sill: 0, height: 2.1 } : { fill }))
      const markup = html()
      for (const label of ['Shape', 'Rect', 'Arch', 'Round']) expect(markup).toContain(`>${label}<`)
      expect(markup).not.toContain('>Rise<')
    }
    load(house({ shape: 'arch', rise: 0.4 }))
    expect(html()).toContain('>Rise<')
  })

  it('shows one Diameter field for a round opening instead of width and height', () => {
    load(house({ shape: 'round', width: 0.8, height: 0.8 }))
    const markup = html()
    expect(markup).toContain('>Diameter<')
    expect(markup).not.toContain('>Width<')
    expect(markup).not.toContain('>Height<')
  })

  it('makes an arch in one edit, keeping width, sill and top', () => {
    load(house())
    cardEdit({ shape: 'arch' })
    // v16 pass 3: a semicircle keeps no rise of its own (0.6, half the width, as drawn).
    expect(opening()).toMatchObject({ shape: 'arch', width: 1.2, height: 1.6, sill: 0.8 })
    expect(opening().rise).toBeUndefined()
    expect(archRise(opening())).toBeCloseTo(0.6)
    expect(labels()).toEqual(['Edit window'])
    cardEdit({ shape: 'rect' })
    expect(opening().shape).toBeUndefined()
    expect(opening().rise).toBeUndefined()
  })

  it('makes a round opening of the smaller side, its centre kept', () => {
    load(house())
    cardEdit({ shape: 'round' })
    // 1.2 x 1.6 with its centre at 1.6: a 1.2 m circle from 1.0 to 2.2.
    expect(opening()).toMatchObject({ shape: 'round', width: 1.2, height: 1.2, sill: 1 })
  })

  it('re-clamps the rise when the width changes', () => {
    load(house({ shape: 'arch', rise: 0.6 }))
    cardEdit({ width: 0.8 })
    expect(opening()).toMatchObject({ width: 0.8, rise: 0.4 })
  })

  it('takes a diameter for both width and height, and keeps the sill', () => {
    load(house({ shape: 'round', width: 0.8, height: 0.8 }))
    cardEdit({ width: 1, height: 1 })
    expect(opening()).toMatchObject({ width: 1, height: 1, sill: 0.8 })
  })

  it('turns a round opening given a door fill into a rect door, in one edit, with a toast', () => {
    load(house({ shape: 'round', width: 1, height: 1, sill: 0.5 }))
    cardEdit({ fill: 'door' })
    expect(opening().shape).toBeUndefined()
    expect(opening()).toMatchObject({ fill: 'door', sill: 0 })
    expect(labels()).toEqual(['Edit door'])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([DOORS_ARE_RECT_OR_ARCH])
  })

  it('keeps a door rect when asked to be round, with the toast', () => {
    load(house({ fill: 'door', sill: 0, height: 2.1 }))
    cardEdit({ shape: 'round' })
    expect(opening().shape).toBeUndefined()
    expect(labels()).toEqual([])
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([DOORS_ARE_RECT_OR_ARCH])
  })
})

describe('resizing a shaped opening', () => {
  it("changes a round opening's diameter from any handle", () => {
    const placed = placedOf(house({ shape: 'round', width: 0.8, height: 0.8 }).openings.x)
    expect(resized(placed, 'end', 3.6).spec).toMatchObject({ width: 1, height: 1, sill: 0.8 })
    expect(resized(placed, 'top', 1.8).spec).toMatchObject({ width: 1, height: 1, sill: 0.8 })
    // The bottom handle keeps the top.
    expect(resized(placed, 'bottom', 0.6).spec).toMatchObject({ width: 1, height: 1, sill: 0.6 })
  })

  it("re-clamps an arch's rise", () => {
    const placed = placedOf(house({ shape: 'arch', rise: 0.6 }).openings.x)
    expect(resized(placed, 'end', 3.4).spec.rise).toBe(0.5)
  })
})
