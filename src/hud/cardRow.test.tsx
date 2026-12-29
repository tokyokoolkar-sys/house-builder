// The card row (SPEC v9 Q8), the group card below it, and edit mode's line on the card (Q2).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { insertClip, QUARTER_ONLY } from '../core/group'
import { cancelPlacing, selectedClip, usePlacing } from '../core/groupActions'
import { useHouse } from '../core/store'
import type { Selection, Stair } from '../core/types'
import { useUI } from '../core/ui'
import { setMore } from '../features/bar/barStore'
import { More } from '../features/bar/More'
import { SelectionBar } from '../features/bar/SelectionBar'
import { markup as barMarkup, names as barNames } from '../features/bar/testBar'
import { newRoof } from '../features/roofs/room'
import { addOpening, docWith } from '../features/walls/testDocs'
import { CARD_ACTIONS } from './cardActions'
import { toggleHidden } from '../core/visibility'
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
  it('holds rotate left, rotate right, duplicate and delete, in that order, then repeat, save as part (v12) and Add (v20)', () => {
    const row = buttons(html(<CardRow />))
    expect(row.map((b) => b.text)).toEqual(['↺', '↻', 'Duplicate', 'Delete', 'Repeat', 'Save as part', 'Add to selection'])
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

  describe('a stair', () => {
    const stair: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }
    beforeEach(() => {
      const doc = docWith({})
      // A climb of 3 m (the level and its slab): 16 treads, 4.48 m from the foot, so the footprint's middle is (2.24, 0).
      doc.levels[0].height = 2.8
      doc.stairs.s = structuredClone(stair)
      doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 2, z: 3 }, section: 'round', width: 0.2, height: 2.8, finish: { kind: 'metal', color: '#6e757d' } }
      house().load(doc)
    })

    it('turns about the middle of its footprint, not its foot, and back', () => {
      useUI.getState().setSelected([{ kind: 'stair', id: 's' }])
      run('Rotate right')
      expect(house().doc.stairs.s).toMatchObject({ at: { x: 2.24, z: -2.24 }, dir: 1 })
      run('Rotate left')
      expect(house().doc.stairs.s).toMatchObject({ at: { x: 0, z: 0 }, dir: 0 })
    })

    it('turns with a column about the middle of both footprints, in quarter turns', () => {
      useUI.getState().setSelected([{ kind: 'stair', id: 's' }, { kind: 'column', id: 'c' }])
      // The stair reaches x 0..4.48 and z -0.5..0.5, the column stands at (2, 3): the middle is (2.24, 1.25).
      run('Rotate right')
      expect(house().doc.stairs.s).toMatchObject({ at: { x: 3.49, z: -0.99 }, dir: 1 })
      expect(house().doc.columns.c.at).toEqual({ x: 0.49, z: 1.01 })
      expect(insertClip(house().doc, selectedClip().clip, { centre: { x: 0, z: 0 }, angle: Math.PI / 4 }, { replace: true })).toEqual({ error: QUARTER_ONLY })
    })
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

/** v57: a wall has its bar and no card (SPEC v57 rule 19), so its card's lines are looked at on a roof. */
const roof: Selection = { kind: 'roof', id: 'r' }
const withRoof = () => {
  const doc = structuredClone(house().doc)
  doc.roofs.r = newRoof('r', { nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }], bulges: [0, 0, 0] }, { levelId: 'ground', style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 })
  house().load(doc)
}

describe('the options card', () => {
  beforeEach(() => {
    withRoof()
    useUI.getState().setSelected([roof])
  })

  it("starts a selected object's card with the row", () => {
    const markup = html(<OptionsCard />)
    expect(markup).toMatch(/<h2>Roof<\/h2><div class="option-row card-row">/)
  })

  it('gives a room no turn, duplicate or delete in More; only a disabled Repeat that says why, and Save as part (v12)', () => {
    house().load(docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] }))
    useUI.getState().setSelection({ kind: 'room', id: 'x', levelId: 'ground', at: { x: 0, z: 0 } })
    setMore(true)
    const row = buttons(barMarkup(<More />)).filter((b) => ['↺', '↻', 'Duplicate', 'Delete', 'Repeat', 'Save as part'].includes(b.text))
    expect(row.map((b) => b.text)).toEqual(['Repeat', 'Save as part'])
    expect(row[0].attributes).toContain('disabled')
    expect(row[0].attributes).toContain("title=\"A room can&#x27;t be repeated: repeat its walls\"")
  })

  it('leaves several to the bar, which has the row’s actions and the two mirrors', () => {
    useUI.getState().setSelected([wallA, roof])
    expect(html(<OptionsCard />)).toBe('')
    const bar = barMarkup(<SelectionBar />)
    expect(bar).toContain('<strong class="bar-name">2 things</strong>')
    expect(barNames(bar)).toEqual(['Turn left', 'Turn right', 'Mirror left to right', 'Mirror front to back', 'Duplicate', 'Delete', 'Hide', 'Lock', 'More'])
  })

  it('says edit mode is on above whatever it shows', () => {
    expect(html(<OptionsCard />)).not.toContain('Edit mode')
    useUI.getState().setEditing(true)
    expect(html(<OptionsCard />)).toMatch(/^<section[^>]*><p class="edit-hint">Edit mode · Tab to leave<\/p><h2>Roof<\/h2>/)
    useUI.getState().setSelected([wallA, roof])
    expect(barMarkup(<SelectionBar />)).toContain('Edit mode · Tab to leave')
    useUI.getState().setSelected([])
    // v57 (SPEC v57 rule 5): with nothing selected there is no card, and the line in the strip's place says it (hand.test).
    expect(html(<OptionsCard />)).toBe('')
  })
})

describe('the card row: Hide and Lock (SPEC v14 rule 1)', () => {
  it('ends the first row with Hide and Lock, and a room\'s card has neither', () => {
    const markup = html(<CardRow />)
    expect(markup).toContain('aria-label="Hide"')
    expect(markup).toContain('title="Hide (H)"')
    expect(markup).toContain('aria-label="Lock"')
    expect(markup).toContain('title="Lock (L)"')
    expect(markup.indexOf('>Delete<')).toBeLessThan(markup.indexOf('aria-label="Hide"'))
    expect(markup.indexOf('aria-label="Hide"')).toBeLessThan(markup.indexOf('aria-label="Lock"'))
    expect(markup.indexOf('aria-label="Lock"')).toBeLessThan(markup.indexOf('>Repeat<'))
    expect(html(<CardRow keepOnly />)).not.toContain('aria-label="Hide"')
  })

  it('Hide on a selected wall hides it in one commit and clears the selection', () => {
    useUI.getState().setSelected([wallA])
    const before = house().past.length
    toggleHidden() // what the card's Hide button calls
    expect(house().doc.walls.a.hidden).toBe(true)
    expect(house().past).toHaveLength(before + 1)
    expect(useUI.getState().selected).toEqual([])
  })
})
