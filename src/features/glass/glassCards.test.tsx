// v21 rules U1 and U2: the Glass group on the opening's and the railing's card (SPEC v21 21d).
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { SelectedOpeningOptions } from '../openings/OpeningOptions'
import { SelectedRailingOptions } from '../railings/RailingOptions'
import { railingOf } from '../railings/railingPlace'
import { GLASS_TINT_COLOR } from './tints'

/** A 6 m wall with one opening in its middle. */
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

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: true, viewing: null, selection: null, selected: [], toasts: [] })
})

describe('the Glass group on an opening card', () => {
  it('shows for a glass fill, and not for a door', () => {
    useHouse.getState().load(house({ fill: 'glass' }))
    useUI.getState().setSelection({ kind: 'opening', id: 'x' })
    expect(html(<SelectedOpeningOptions />)).toContain('>Frosted<')

    useHouse.getState().load(house({ fill: 'door', sill: 0, height: 2.1 }))
    useUI.getState().setSelection({ kind: 'opening', id: 'x' })
    expect(html(<SelectedOpeningOptions />)).not.toContain('>Frosted<')
  })

  it('hides Size for no pattern, and shows the tints with their swatches', () => {
    useHouse.getState().load(house({ fill: 'glass' }))
    useUI.getState().setSelection({ kind: 'opening', id: 'x' })
    const plain = html(<SelectedOpeningOptions />)
    expect(plain).not.toContain('>Size<')
    for (const label of ['Pattern', 'Tint', 'Frosted']) expect(plain).toContain(`>${label}<`)
    for (const colour of Object.values(GLASS_TINT_COLOR)) expect(plain).toContain(`background:${colour}`)

    useHouse.getState().load(house({ fill: 'glass', glass: { pattern: 'ribs', size: 0.02, tint: 'clear', roughness: 0 } }))
    useUI.getState().setSelection({ kind: 'opening', id: 'x' })
    expect(html(<SelectedOpeningOptions />)).toContain('>Size<')
  })

  it('is not in the placing card: a window to be placed has no glass yet', () => {
    useHouse.getState().load(house({ fill: 'glass' }))
    useUI.getState().setSelection(null)
    expect(html(<SelectedOpeningOptions />)).toBe('')
  })
})

describe('the Glass group on a railing card', () => {
  const railing = (kind: 'glass' | 'bars') => {
    const doc = emptyDoc()
    doc.railings.r = railingOf('r', 'ground', [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind, 0)
    return doc
  }

  it('shows for a glass railing, and not for bars', () => {
    useHouse.getState().load(railing('glass'))
    useUI.getState().setSelection({ kind: 'railing', id: 'r' })
    expect(html(<SelectedRailingOptions />)).toContain('>Frosted<')

    useHouse.getState().load(railing('bars'))
    useUI.getState().setSelection({ kind: 'railing', id: 'r' })
    expect(html(<SelectedRailingOptions />)).not.toContain('>Frosted<')
  })
})
