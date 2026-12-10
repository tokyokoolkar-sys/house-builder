// The thickness cards: the selected wall's, and the wall tool's (SPEC v12 rules 9 and 11).
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { SelectedWallOptions, WallToolOptions } from './WallOptions'
import { docWith } from './testDocs'
import { useWallSettings } from './wallSettings'

/** A server render reads each store's first state, so the current one is poured into it for the render. */
function html(element: ReactElement): string {
  const restore = [useUI, useHouse, useWallSettings].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(element)
  restore.forEach((undo) => undo())
  return markup
}

/** The buttons of a card, as their markup, pressed or not. */
const buttons = (markup: string) => markup.match(/<button[^>]*>[^<]*<\/button>/g) ?? []

beforeEach(() => {
  useWallSettings.setState({ thickness: 0.15, drawOn: 'centre' })
  useHouse.getState().load(docWith({ w: [-3, 0, 3, 0] }))
  useUI.setState({ tool: 'select', selection: { kind: 'wall', id: 'w' } })
})

describe('the selected wall card', () => {
  it('offers the four picks and a field in centimetres, the current pick pressed', () => {
    const markup = html(<SelectedWallOptions />)
    expect(markup).toContain('Thickness')
    const picks = buttons(markup).filter((button) => / cm<\/button>$/.test(button) && !button.includes('aria-label'))
    expect(picks.map((button) => button.replace(/<[^>]+>/g, ''))).toEqual(['10 cm', '15 cm', '20 cm', '30 cm'])
    expect(markup).toMatch(/aria-pressed="true"[^>]*>15 cm</)
    expect(markup).toContain('value="15 cm"')
  })
})

describe('the wall tool card', () => {
  it('offers the thickness and Draw on, centre first pressed', () => {
    const markup = html(<WallToolOptions />)
    expect(markup).toContain('Draw on')
    for (const side of ['Centre', 'Left', 'Right']) expect(markup).toContain(`>${side}</button>`)
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Centre</)
  })

  it('shows the pick the settings hold', () => {
    useWallSettings.setState({ thickness: 0.3, drawOn: 'left' })
    const markup = html(<WallToolOptions />)
    expect(markup).toMatch(/aria-pressed="true"[^>]*>30 cm</)
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Left</)
  })
})
