// The Parts list (SPEC v12 rule 5), as rendered. What the repeat's card had is in More (bar/kinds/repeat.test).
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { NO_PARTS, PartsPanel } from '../../hud/PartsPanel'
import { useParts } from './parts'

/** A server render reads each store's first state, so the current one is poured into that object for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse, useParts] as const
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
const texts = (markup: string) => [...markup.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(([, text]) => text)

describe('the Parts list', () => {
  it('says how to make a part when there is none, and lists each with Place and Delete', () => {
    useParts.setState({ parts: [] })
    expect(html(<PartsPanel onClose={() => {}} />)).toContain(NO_PARTS)
    useParts.setState({ parts: [{ id: 'p', name: 'Porch', text: '{}', savedAt: 0 }] })
    const markup = html(<PartsPanel onClose={() => {}} />)
    expect(markup).toContain('Porch')
    expect(texts(markup)).toEqual(['Place', 'Delete'])
  })
})
