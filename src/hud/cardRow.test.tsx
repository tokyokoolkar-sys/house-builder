// The card row (SPEC v9 Q8), the group card below it, and edit mode's line on the card (Q2).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cancelPlacing, usePlacing } from '../core/groupActions'
import { useHouse } from '../core/store'
import type { Selection } from '../core/types'
import { useUI } from '../core/ui'
import { addOpening, docWith } from '../features/walls/testDocs'
import { CARD_ACTIONS } from './cardActions'
import { CardRow } from './CardRow'
import { OptionsCard } from './OptionsCard'

/**
 * A server render reads each store's first state, so the current one is poured into that object for the
 * length of the render.
 */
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
const buttons = (markup: string) => [...markup.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map(([, attributes, text]) => ({ attributes, text }))
const texts = (markup: string) => buttons(markup).map((b) => b.text)

const wallA: Selection = { kind: 'wall', id: 'a' }
const wallB: Selection = { kind: 'wall', id: 'b' }
const door: Selection = { kind: 'opening', id: 'door' }
const run = (name: string) => CARD_ACTIONS.find((action) => (action.name ?? action.label) === name)!.run()
const house = () => useHouse.getState()

beforeEach(() => {
  // Two 4 m walls 4 m apart, a door in the first.
  house().load(addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }), 'door', 'a', 2))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected([wallA])
})
afterEach(() => cancelPlacing())

describe('the card row', () => {
  it('holds rotate left, rotate right, duplicate and delete, in that order', () => {
    const row = buttons(html(<CardRow />))
    expect(row.map((b) => b.text)).toEqual(['↺', '↻', 'Duplicate', 'Delete'])
    expect(row[0].attributes).toContain('aria-label="Rotate left"')
    expect(row[1].attributes).toContain('aria-label="Rotate right"')
    expect(row.some((b) => b.attributes.includes('disabled'))).toBe(false)
  })

  it('turns right clockwise seen from above (+x toward +z), and left back, one commit each', () => {
    run('Rotate right')
    // About the wall's middle (2, 0): it now runs along z.
    expect(house().doc.walls.a).toMatchObject({ a: { x: 2, z: -2 }, b: { x: 2, z: 2 } })
    run('Rotate left')
    expect(house().doc.walls.a).toMatchObject({ a: { x: 0, z: 0 }, b: { x: 4, z: 0 } })
    expect(house().past.map((e) => e.label)).toEqual(['Rotate 1 object', 'Rotate 1 object'])
  })

  it('turns a group about its footprint, and says why when it cannot', () => {
    useUI.getState().setSelected([wallA, wallB])
    run('Rotate left')
    expect(house().past).toHaveLength(1)
    // Walls at the lot's edge would turn off it.
    house().load(docWith({ e: [11, -4, 11, 4] }))
    useUI.getState().setSelected([{ kind: 'wall', id: 'e' }])
    const before = house().doc
    run('Rotate right')
    expect(house().doc).toBe(before)
    expect(useUI.getState().toasts).toHaveLength(1)
  })

  it('duplicates as Ctrl+D does, a ghost to place on the active level, and deletes as Del does', () => {
    run('Duplicate')
    expect(usePlacing.getState().placing).toMatchObject({ verb: 'Duplicate', levels: { ground: 'ground' } })
    expect(usePlacing.getState().placing?.clip.walls).toHaveLength(1)
    cancelPlacing()
    run('Delete')
    expect(house().doc.walls.a).toBeUndefined()
    expect(house().doc.walls.b).toBeDefined()
  })

  it('offers a lone door no turn, and duplicates it as Ctrl+D does, through the opening tool', () => {
    useUI.getState().setSelected([door])
    const row = buttons(html(<CardRow />))
    expect(row.filter((b) => b.attributes.includes('disabled')).map((b) => b.text)).toEqual(['↺', '↻'])
    run('Duplicate')
    expect(useUI.getState().tool).toBe('opening')
    expect(usePlacing.getState().placing).toBeNull()
  })
})

describe('the options card', () => {
  it("starts a selected object's card with the row", () => {
    const markup = html(<OptionsCard />)
    expect(markup).toMatch(/<h2>Wall<\/h2><div class="option-row card-row">/)
  })

  it('gives a room no row', () => {
    house().load(docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] }))
    useUI.getState().setSelection({ kind: 'room', id: 'x', levelId: 'ground', at: { x: 0, z: 0 } })
    expect(html(<OptionsCard />)).not.toContain('card-row')
  })

  it('gives a group the row and, below it, only the two mirrors', () => {
    useUI.getState().setSelected([wallA, wallB])
    const markup = html(<OptionsCard />)
    expect(markup).toContain('<h2>2 selected</h2>')
    expect(texts(markup)).toEqual(['↺', '↻', 'Duplicate', 'Delete', 'Mirror ←→', 'Mirror ↑↓'])
  })

  it('says edit mode is on above whatever it shows', () => {
    expect(html(<OptionsCard />)).not.toContain('Edit mode')
    useUI.getState().setEditing(true)
    expect(html(<OptionsCard />)).toMatch(/^<section[^>]*><p class="edit-hint">Edit mode · Tab to leave<\/p><h2>Wall<\/h2>/)
    useUI.getState().setSelected([wallA, wallB])
    expect(html(<OptionsCard />)).toMatch(/<p class="edit-hint">Edit mode · Tab to leave<\/p><h2>2 selected<\/h2>/)
    useUI.getState().setSelected([])
    expect(html(<OptionsCard />)).toMatch(/<p class="edit-hint">Edit mode · Tab to leave<\/p><h2>Select<\/h2>/)
  })
})
