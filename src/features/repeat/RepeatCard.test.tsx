// The repeat's card (SPEC v12 rule 3) and the Parts list (rule 5), as rendered.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { OptionsCard } from '../../hud/OptionsCard'
import { NO_PARTS, PartsPanel } from '../../hud/PartsPanel'
import { addOpening, docWith } from '../walls/testDocs'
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

beforeEach(() => {
  const doc = addOpening(docWith({ a: [0, 0, 4, 0] }), 'd', 'a', 2)
  doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'a' }], along: { x: 5, y: 0, z: 0 }, count: 3 }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelection({ kind: 'repeat', id: 'r' })
})

describe('the repeat card', () => {
  it('shows the row (Repeat disabled), the directions without Up for walls, the fields, and its two actions', () => {
    const markup = html(<OptionsCard />)
    expect(markup).toContain('<h2>Repeat</h2>')
    const buttons = texts(markup)
    expect(buttons).toEqual(expect.arrayContaining(['Delete', 'Repeat', 'Save as part', '→ x', '← x', '↓ z', '↑ z', 'Edit original', 'Break apart']))
    expect(buttons).not.toContain('Up')
    expect(markup).toMatch(/<button[^>]*title="Already in a repeat" disabled=""[^>]*>Repeat<\/button>/)
    expect(markup).toContain('value="5 m"')
    expect(markup).toContain('3 in all, the original included')
    expect(markup).not.toContain('Second direction')
  })

  it('shows the second direction once the grid is on, and Along wall for a lone opening', () => {
    useHouse.getState().commit('Grid', (draft) => {
      draft.repeats.r.across = { x: 0, y: 0, z: 2 }
      draft.repeats.r.acrossCount = 2
    })
    expect(html(<OptionsCard />)).toContain('Second direction')
    useHouse.getState().commit('Opening', (draft) => {
      draft.repeats.r = { id: 'r', members: [{ kind: 'opening', id: 'd' }], along: { x: 1, y: 0, z: 0 }, count: 2 }
    })
    const markup = html(<OptionsCard />)
    expect(texts(markup)).toContain('Along wall')
    expect(texts(markup)).not.toContain('→ x')
  })
})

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
