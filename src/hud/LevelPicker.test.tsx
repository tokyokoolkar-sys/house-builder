// The level list (v13 rule 7): each level's base under its name, in base order; the card's "Starts at" (rule 6).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../core/doc'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { referenceHouses } from '../dev/referenceHouses'
import { useLevelCard } from './levelCardStore'
import { LevelPicker } from './LevelPicker'

/** A server render reads each store's first state, so the current one is poured into that object for the render. */
function html(element: ReactElement): string {
  const stores = [useUI, useHouse, useLevelCard] as const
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
const bases = (markup: string) => [...markup.matchAll(/class="level-base">([^<]*)</g)].map(([, text]) => text)
const names = (markup: string) => [...markup.matchAll(/class="icon-button level-button" aria-label="([^"]*)"/g)].map(([, name]) => name)
const startsAt = (markup: string) => /aria-label="Starts at" value="([^"]*)"/.exec(markup)?.[1]

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', toasts: [] })
  useLevelCard.setState({ open: null })
})

describe('the level list', () => {
  it("shows each level's base under its name, top first, and nothing new for the ground", () => {
    const built = referenceHouses()['split-house']
    built.levels.push({ id: 'top', height: 3 })
    useHouse.getState().load(built)
    const markup = html(<LevelPicker />)
    expect(names(markup)).toEqual(['Add level', 'Level 2', 'Level 1', 'Ground'])
    expect(bases(markup)).toEqual(['+4.3 m', '+1.5 m'])
  })

  it('shows a stacked level where it stacks', () => {
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7 })
    useHouse.getState().load(built)
    expect(bases(html(<LevelPicker />))).toEqual(['+3.2 m'])
  })
})

describe('the level card', () => {
  it('has "Starts at" for a level above the ground, shown to the centimetre', () => {
    const built = referenceHouses()['split-house']
    useHouse.getState().load(built)
    const wing = built.levels[1].id
    useUI.setState({ activeLevelId: wing })
    useLevelCard.setState({ open: { panel: 'card', levelId: wing } })
    expect(startsAt(html(<LevelPicker />))).toBe('+1.50 m')
  })

  it('has none for the ground', () => {
    useLevelCard.setState({ open: { panel: 'card', levelId: 'ground' } })
    const markup = html(<LevelPicker />)
    expect(markup).toContain('Wall height')
    expect(startsAt(markup)).toBeUndefined()
  })
})
