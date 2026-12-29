// The Hidden and locked list (SPEC v14 rule 15): what it lists, and its buttons (the same html read as the card row's).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { listFlagged, setHidden, setLocked } from '../core/visibility'
import { addOpening, docWith } from '../features/walls/testDocs'
import { HiddenList } from './HiddenList'

/** A server render reads each store's first state, so the current one is poured in for the length of the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse] as const
  const restore = stores.map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}

beforeEach(() => {
  useHouse.getState().load(addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }), 'door', 'a', 2))
  useUI.setState({ selection: null, selected: [], toasts: [] })
})

describe('the Hidden and locked list', () => {
  it('lists each hidden or locked object with Show and Unlock, and Show all and Unlock all at the top', () => {
    setHidden([{ kind: 'wall', id: 'a' }], true)
    setLocked([{ kind: 'wall', id: 'b' }], true)
    const markup = html(<HiddenList rows={listFlagged(useHouse.getState().doc)} />)
    expect(markup).toContain('>Show all<')
    expect(markup).toContain('>Unlock all<')
    expect(markup).toContain('aria-label="Show Wall · Ground"')
    expect(markup).toContain('aria-label="Unlock Wall · Ground"')
    expect(markup.indexOf('Show all')).toBeLessThan(markup.indexOf('Wall · Ground'))
  })

  it('shows nothing for a flag that is not set', () => {
    setLocked([{ kind: 'wall', id: 'b' }], true)
    const markup = html(<HiddenList rows={listFlagged(useHouse.getState().doc)} />)
    expect(markup).not.toContain('aria-label="Show Wall')
    expect(markup).toContain('aria-label="Unlock Wall · Ground"')
  })
})

import { escapeCloses, outsidePress } from './listDismiss'
describe('closing the panel it is in (SPEC v14 rule 15, v57 rule 27)', () => {
  it('a press outside its anchor closes it; a press inside does not', () => {
    const anchor = { contains: (node: unknown) => node === 'inside' }
    expect(outsidePress(anchor, 'outside')).toBe(true)
    expect(outsidePress(anchor, 'inside')).toBe(false)
    expect(outsidePress(null, 'outside')).toBe(false)
  })

  it('Escape closes it and stops there; other keys do nothing', () => {
    let closed = 0
    let stopped = 0
    expect(escapeCloses({ key: 'Escape', stopPropagation: () => void stopped++ }, () => void closed++)).toBe(true)
    expect(closed).toBe(1)
    expect(stopped).toBe(1)
    expect(escapeCloses({ key: 'a', stopPropagation: () => void stopped++ }, () => void closed++)).toBe(false)
    expect(closed).toBe(1)
    expect(stopped).toBe(1)
  })
})
