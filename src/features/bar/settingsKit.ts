// For the settings tests (SPEC v57 rule 36), one file for each kind: each line of a card of v56 has the place where it is now, and is pressed
// or typed there. The thing that comes of it is the one the old card made.
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { setMenu, toggleChange, useBar } from './barStore'
import { barThing } from './barThing'
import { coloursOf } from './colours'
import { thingRecord } from './kinds'
import { pickChange, thingPictures } from './looks'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { addAlong, followerIn, followLine } from './settingsFollow'
import SETTINGS from './settingsOfV56.json'
import { VIEWS } from './settingsViews'
import { Strip } from './Strip'
import { markup, names } from './testBar'

export { pressIn, typeIn } from './settingsPress'

/** The settings of each view, by their group; those in no group under 'card', or by where they were for what had its bar already ('bar', 'strip', 'more'). */
export const LISTS = SETTINGS as unknown as Record<string, Record<string, string[]>>
export const groupOf = (key: string) => key.replace(/^(card|more): /, '')

export interface Setting<Item> {
  /** where it is now, for a person who looks for it */
  place: string
  /** what makes the old card show the line, where the thing as it is had it not */
  ready?: Partial<Item> | ((own: Item) => Partial<Item>)
  /** sets it at the new place; `false`: it is there, and says it cannot be */
  set: (option: string) => void | false | Promise<void | false>
  /** what the old card made of it */
  old: (own: Item, option: string) => Item
}

/** What stood in no group of the card, by the name its button has now. */
export interface Loose<Item> {
  /** the bar, More, or what draws it */
  place: 'bar' | 'more' | (() => string)
  name?: string
  ready?: Partial<Item>
}

/** Every card's first rows. */
export const FIRST_ROWS = {
  'Rotate left': { place: 'bar', name: 'Turn left' },
  'Rotate right': { place: 'bar', name: 'Turn right' },
  Duplicate: { place: 'bar' },
  Delete: { place: 'bar' },
  Hide: { place: 'bar' },
  Lock: { place: 'bar' },
  Repeat: { place: 'more' },
  'Save as part': { place: 'more' },
  Add: { place: 'more' },
  'Mirror ←→': { place: 'bar', name: 'Mirror left to right' },
  'Mirror ↑↓': { place: 'bar', name: 'Mirror front to back' },
} as const satisfies Record<string, Loose<never>>

/** The kind's file looks at all the views it has in settingsViews, and at no other. */
export const allViewsOf = (kind: keyof typeof VIEWS, here: readonly string[]) =>
  it('every view of its own has its places here', () => expect([...here].sort()).toEqual([...VIEWS[kind]].sort()))

/** That a button which stood in no group is where it is now. The thing is selected. */
export function expectLoose(option: string, loose: Record<string, Loose<never>>): void {
  expect(loose[option], `no place for ${option}`).toBeDefined()
  const { place, name = option } = loose[option]
  if (place === 'more') useBar.setState({ more: true })
  const html = typeof place === 'function' ? place() : markup(createElement(place === 'more' ? More : SelectionBar))
  expect(names(html)).toContain(name)
}

/** Laid out as text: a field that is absent and one that is undefined are the same house. */
const plain = (one: unknown): unknown => JSON.parse(JSON.stringify(one))

interface Cards<Item extends object> {
  /** the house each view was read in */
  houses: Record<string, HouseDoc>
  /** the thing the view is of, in that house */
  of: (house: HouseDoc) => Item
  /** the same in the house as it is now */
  now: () => Item
  /** loads that house with the thing selected */
  open: (house: HouseDoc) => void
  settings: Record<string, Setting<Item>>
  loose: Record<string, Loose<Item>>
}

/** Goes through every line of those views. */
export function testCards<Item extends object>({ houses, of, now, open, settings, loose }: Cards<Item>): void {
  const openWith = (house: HouseDoc, ready: Partial<Item> = {}) => {
    const made = structuredClone(house)
    const item = Object.assign(of(made), structuredClone(ready))
    for (const [key, value] of Object.entries(ready)) if (value === undefined) Reflect.deleteProperty(item, key)
    open(made)
  }

  describe.each(Object.keys(houses))('%s', (view) => {
    const card = Object.entries(LISTS[view]).filter(([key]) => /^(card|more): /.test(key))

    it.each(card.flatMap(([key, options]) => options.map((option): [string, string] => [groupOf(key), option])))('%s: %s', async (group, option) => {
      const setting = settings[group] as Setting<Item> | undefined
      openWith(houses[view], typeof setting?.ready === 'function' ? setting.ready(of(houses[view])) : setting?.ready)
      // What is the same for every kind (settingsFollow).
      const selection = useUI.getState().selected[0]
      if (group === 'Follow') return addAlong(selection, option)
      const follower = followerIn(useHouse.getState().doc, now())
      if (follower && followLine(follower, group, option)) return
      if (!setting) throw new Error(`no place for ${group}`)
      const before = plain(now())
      const old = plain(setting.old(now(), option))
      const set = await setting.set(option)
      expect(plain(now())).toEqual(set === false ? before : old)
      // What the new place says cannot be, the old card did not do either.
      if (set === false) expect(old).toEqual(before)
    })

    it.each(LISTS[view].card ?? [])('%s', (option) => {
      openWith(houses[view], loose[option]?.ready)
      expectLoose(option, loose as Record<string, Loose<never>>)
    })
  })
}

/** What a kind that had its bar in v56 says otherwise now. */
const SAID: Record<string, string> = { 'Sizes and the rest': 'More', '(colours)': 'Forest', 'Custom colour <color>': 'Custom colour', 'Handrail: By itself': 'By itself' }

/** Every name the bar and its colours have, with each of the thing's pictures; every one of the strip, and of More. `also`: of what these open, or of the thing changed. */
export function testNames(view: string, open: () => void, also: Partial<Record<'bar' | 'more', () => string>> = {}): void {
  const has = (html: string, name: string) => [`aria-label="${name}"`, `title="${name}"`, `>${name}<`].some((said) => html.includes(said))
  const all = { bar: '', strip: '', more: '' }
  const look = () => {
    const [doc, thing] = [useHouse.getState().doc, barThing()!]
    for (const menu of [null, ...(thingRecord(thing.kind)?.menus ?? []), ...coloursOf(doc, thing, {}).map((colour) => colour.menu)]) {
      setMenu(menu)
      all.bar += markup(createElement(SelectionBar))
    }
    setMenu(null)
    useBar.setState({ more: true })
    all.more += markup(createElement(More))
    useBar.setState({ more: false })
  }
  for (const place of ['bar', 'more'] as const) {
    open()
    all[place] += also[place]?.() ?? ''
  }
  open()
  look()
  toggleChange(barThing()!.kind)
  all.strip = markup(createElement(Strip))
  for (const picture of thingPictures(useHouse.getState().doc, barThing()!)) {
    open()
    pickChange(barThing()!, picture.look)
    look()
  }
  for (const place of ['bar', 'strip', 'more'] as const) expect((LISTS[view][place] ?? []).filter((name) => !has(all[place], SAID[name] ?? name)), `${view}, ${place}`).toEqual([])
}
