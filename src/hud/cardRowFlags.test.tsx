// Hide and Lock sit on a row of their own under the card's first row, with their labels and pressed state (SPEC v14 rule 1).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { docWith } from '../features/walls/testDocs'
import { CardRow } from './CardRow'

const html = (element: ReactElement): string => {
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

const wallA = { kind: 'wall' as const, id: 'a' }

beforeEach(() => {
  useHouse.getState().load(docWith({ a: [0, 0, 4, 0] }))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], selection: wallA, selected: [wallA] })
})

describe('the card row flags', () => {
  it('puts Hide and Lock on their own row, after the first row, with their labels', () => {
    const markup = html(<CardRow />)
    expect(markup).toContain('card-row-flags')
    expect(markup.indexOf('card-row-flags')).toBeGreaterThan(markup.indexOf('>Delete<'))
    expect(markup).toMatch(/<button[^>]*aria-label="Hide"[^>]*title="Hide \(H\)"/)
    expect(markup).toMatch(/<button[^>]*aria-label="Lock"[^>]*title="Lock \(L\)"/)
  })

  it('shows Hide pressed while the selected wall is hidden, and Lock while it is locked', () => {
    const doc = useHouse.getState().doc
    useHouse.getState().load({ ...doc, walls: { a: { ...doc.walls.a, hidden: true, locked: true } } })
    useUI.setState({ selected: [wallA], selection: wallA })
    const markup = html(<CardRow />)
    expect(markup).toMatch(/<button[^>]*aria-label="Hide"[^>]*aria-pressed="true"/)
    expect(markup).toMatch(/<button[^>]*aria-label="Lock"[^>]*aria-pressed="true"/)
  })
})
