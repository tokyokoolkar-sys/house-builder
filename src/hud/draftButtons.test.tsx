// The draft buttons on the options card (SPEC v20 20c rule 3), and Cancel while a group is placed.
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cancelPlacing, usePlacing } from '../core/groupActions'
import { useHouse } from '../core/store'
import type { Selection, ToolId } from '../core/types'
import { emitToolKey, subscribeToolKey } from '../core/toolKeys'
import { useUI } from '../core/ui'
import { SelectionBar } from '../features/bar/SelectionBar'
import { markup } from '../features/bar/testBar'
import { addOpening, docWith } from '../features/walls/testDocs'
import { CARD_ACTIONS } from './cardActions'
import { TurnButton } from './DraftButtons'
import { DRAFT_BUTTONS, DRAFT_TOOLS, TURN_BUTTON, TURN_TOOLS } from './draftKeys'
import { OptionsCard } from './OptionsCard'

/** A server render reads each store's first state, so the current one is poured into that object for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse, usePlacing] as const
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
const labels = (markup: string) => [...markup.matchAll(/aria-label="([^"]*)"/g)].map(([, label]) => label)

const wallA: Selection = { kind: 'wall', id: 'a' }
const run = (name: string) => CARD_ACTIONS.find((action) => (action.name ?? action.label) === name)!.run()

beforeEach(() => {
  useHouse.getState().load(addOpening(docWith({ a: [0, 0, 4, 0], b: [0, 4, 4, 4] }), 'door', 'a', 2))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], selection: null, selected: [] })
})
afterEach(() => cancelPlacing())

const card = (tool: ToolId) => {
  useUI.setState({ tool })
  return labels(html(<OptionsCard />))
}

describe('draft buttons', () => {
  it('shows Done, Back and Cancel under the drawing tools, and nothing under the others', () => {
    for (const tool of DRAFT_TOOLS) expect(card(tool), tool).toEqual(expect.arrayContaining(['Done', 'Back', 'Cancel']))
    for (const tool of ['select', 'paint', 'furniture', 'site'] as const) expect(card(tool), tool).not.toContain('Done')
  })

  it('names the drawing tools the brief lists; v55: but the railing, whose three are in its strip (strip.test); v57: and Measure, by its line (hand.test), and Floor, Roof and the knife, in their strips', () => {
    expect([...DRAFT_TOOLS].sort()).toEqual(['wall'])
  })

  it('emits the key each button is for, which the tools already listen to', () => {
    const heard: string[] = []
    const unsubscribe = DRAFT_BUTTONS.map(({ key }) => subscribeToolKey(key, () => void heard.push(key)))
    for (const { key } of DRAFT_BUTTONS) emitToolKey(key)
    unsubscribe.forEach((undo) => undo())
    expect(heard).toEqual(['Enter', 'Backspace', 'Escape'])
    expect(DRAFT_BUTTONS.map(({ label }) => label)).toEqual(['Done', 'Back', 'Cancel'])
  })
})

describe('Turn (R) for a finger', () => {
  it('is shown for opening, furniture and wall, and nowhere else; v57: Room’s stands by its line (hand.test), a roof’s in its strip', () => {
    expect([...TURN_TOOLS].sort()).toEqual(['furniture', 'opening', 'wall'])
    for (const tool of TURN_TOOLS) expect(card(tool).filter((label) => label === 'Turn'), tool).toHaveLength(1)
    for (const tool of ['select', 'floor', 'roof', 'shape', 'railing', 'measure', 'paint', 'column', 'stair', 'site'] as const) {
      expect(card(tool), tool).not.toContain('Turn')
    }
  })

  it('sits with the draft buttons for wall, and alone for the others', () => {
    useUI.setState({ tool: 'wall' })
    expect(html(<OptionsCard />)).toMatch(/aria-label="Cancel"[^]*?aria-label="Turn"/)
    expect(card('opening')).not.toContain('Done')
    expect(card('room')).not.toContain('Done')
  })

  it("emits 'R', with the title the keyboard key gives", () => {
    const heard: string[] = []
    const unsubscribe = subscribeToolKey('R', () => void heard.push('R'))
    // The button's own click, as the card renders it: the row holds one key button, which draws a <button>.
    const key = (TurnButton() as ReactElement<{ children: ReactElement<{ button: typeof TURN_BUTTON }> }>).props.children
    const button = (key.type as (props: { button: typeof TURN_BUTTON }) => ReactElement<{ onClick: () => void }>)(key.props)
    button.props.onClick()
    unsubscribe()
    expect(heard).toEqual(['R'])
    expect(TURN_BUTTON).toEqual({ key: 'R', label: 'Turn', title: 'Turn (R)' })
    useUI.setState({ tool: 'furniture' })
    expect(html(<OptionsCard />)).toContain('title="Turn (R)"')
  })
})

describe('Cancel while placing', () => {
  it('is shown only while a group is being placed; v57: in the bar for a wall', () => {
    useUI.getState().setSelected([wallA])
    const bar = () => labels(markup(<SelectionBar />))
    expect(bar()).not.toContain('Cancel placing')
    run('Duplicate')
    expect(bar()).toContain('Cancel placing')
    cancelPlacing()
    expect(bar()).not.toContain('Cancel placing')
  })
})
