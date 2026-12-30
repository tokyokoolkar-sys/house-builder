// The storeys (v13 rule 7, v57 rule 31): each one's name, and in its tooltip where it starts, in base order; the card's "Starts at" (rule 6).
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../core/doc'
import { docWith } from '../features/walls/testDocs'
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
const bases = (markup: string) => [...markup.matchAll(/title="[^"]*starts at (\+[^ ]* m)/g)].map(([, text]) => text)
const names = (markup: string) => [...markup.matchAll(/class="level-button"[^>]*>([^<]*)</g)].map(([, name]) => name)
const startsAt = (markup: string) => /aria-label="Starts at" value="([^"]*)"/.exec(markup)?.[1]

beforeEach(() => {
  useHouse.getState().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', toasts: [] })
  useLevelCard.setState({ open: null })
})

describe('the level list', () => {
  it("has each storey's name, top first, and where it starts in its tooltip, and nothing of that for the ground", () => {
    const built = referenceHouses()['split-house']
    built.levels.push({ id: 'top', height: 3 })
    useHouse.getState().load(built)
    const markup = html(<LevelPicker />)
    expect(names(markup)).toEqual(['+ Storey', 'Storey 3', 'Upstairs', 'Ground'])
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

it('what is grey says why under it: a fifth storey, and the ground, which stays', () => {
  const built = emptyDoc()
  built.levels.push({ id: 'l1', height: 2.7 })
  useHouse.getState().load(built)
  useLevelCard.setState({ open: { panel: 'card', levelId: 'ground' } })
  const why = () => [...html(<LevelPicker />).matchAll(/<p class="level-why">([^<]*)</g)].map(([, text]) => text)
  expect(why()).toEqual(['The ground stays'])
  built.levels.push({ id: 'l2', height: 2.7 }, { id: 'l3', height: 2.7 })
  useHouse.getState().load(structuredClone(built))
  expect(why()).toEqual(['4 at most', 'A house has at most 4 storeys', 'The ground stays'])
})

describe('the card: "Add storey above" and the locked count', () => {
  it('is enabled between two levels that have room', () => {
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7 })
    useHouse.getState().load(built)
    useLevelCard.setState({ open: { panel: 'card', levelId: 'ground' } })
    const tag = /<button[^>]*level-add-above[^>]*>/.exec(html(<LevelPicker />))?.[0] ?? ''
    expect(tag).not.toBe('')
    expect(tag).not.toContain('disabled')
  })

  it('is disabled with the reason as its title when a side has less than 0.5 m', () => {
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7, base: 0.8 })
    useHouse.getState().load(built)
    useLevelCard.setState({ open: { panel: 'card', levelId: 'ground' } })
    const markup = html(<LevelPicker />)
    const tag = /<button[^>]*level-add-above[^>]*>Add storey above<\/button>/.exec(markup)?.[0] ?? ''
    expect(tag).toContain('disabled')
    expect(tag).toContain('title="Ground and the storey above need 0.5 m on each side of a new storey"')
  })
})

describe('the delete button with locked objects on the level', () => {
  function levelWithWalls(locked: boolean) {
    const built = docWith({ a: [0, 0, 4, 0], b: [0, 3, 4, 3] })
    built.levels.push({ id: 'l1', height: 2.7 })
    for (const wall of Object.values(built.walls)) {
      wall.levelId = 'l1'
      if (locked) wall.locked = true
    }
    useHouse.getState().load(built)
    useUI.setState({ activeLevelId: 'l1' })
    useLevelCard.setState({ open: { panel: 'card', levelId: 'l1' } })
    return html(<LevelPicker />)
  }

  it('reads "Delete storey · 2 locked" when two locked walls stand on it', () => {
    expect(levelWithWalls(true)).toContain('Delete storey · 2 locked')
  })

  it('v18: counts a locked railing and a locked piece of furniture too', () => {
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7 })
    built.railings.r = { id: 'r', levelId: 'l1', nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'bars', height: 1, finish: { kind: 'metal', color: 'ink' }, locked: true }
    built.furniture.f = { id: 'f', levelId: 'l1', kind: 'desk', at: { x: 1, z: 1 }, rotationDeg: 0, width: 1.2, depth: 0.6, height: 0.75, locked: true }
    useHouse.getState().load(built)
    useUI.setState({ activeLevelId: 'l1' })
    useLevelCard.setState({ open: { panel: 'card', levelId: 'l1' } })
    expect(html(<LevelPicker />)).toContain('Delete storey · 2 locked')
  })

  it('reads "Delete storey" when nothing on it is locked', () => {
    const markup = levelWithWalls(false)
    expect(markup).toContain('>Delete storey</button>')
    expect(markup).not.toContain('locked')
  })
})
