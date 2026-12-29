// For the settings tests (SPEC v57 rule 36), one file for each kind: each line of a card of v56 has the place where it is now, and is pressed
// or typed there. The thing that comes of it is the one the old card made.
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { recordsOf } from '../../core/collections'
import { cancelPlacing, canTurn, usePlacing } from '../../core/groupActions'
import { useStickyKeys } from '../../core/stickyKeys'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { loadCatalog } from '../catalog/catalogList'
import { repeatProblem } from '../repeat/actions'
import { useParts } from '../repeat/parts'
import { setMenu, toggleChange, useBar } from './barStore'
import { barThing } from './barThing'
import { coloursOf } from './colours'
import { thingRecord } from './kinds'
import { pickChange, thingPictures } from './looks'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { shown, type Shown } from './settingsButtons'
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
  /** presses it, and looks at what comes of it; absent where it is one of those below */
  press?: () => void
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
  Add: { place: 'more', name: 'Add to selection' },
  'Mirror ←→': { place: 'bar', name: 'Mirror left to right' },
  'Mirror ↑↓': { place: 'bar', name: 'Mirror front to back' },
} as const satisfies Record<string, Loose<never>>

/** The kind's file looks at all the views it has in settingsViews, and at no other. */
export const allViewsOf = (kind: keyof typeof VIEWS, here: readonly string[]) =>
  it('every view of its own has its places here', () => expect([...here].sort()).toEqual([...VIEWS[kind]].sort()))

type Flags = { hidden?: boolean; locked?: boolean }
const selectedNow = (): (Flags | undefined)[] => {
  const { doc } = useHouse.getState()
  return useUI.getState().selected.map(({ kind, id }) => (recordsOf(doc, kind) as Record<string, Flags> | undefined)?.[id])
}

/** What each of the buttons that any thing has does to what is selected: pressed at its new place, and looked at in the house. */
const PRESSED: Record<string, (bar: Shown, more: Shown) => void> = {
  'Rotate left': (bar) => turned(bar, 'left'),
  'Rotate right': (bar) => turned(bar, 'right'),
  Duplicate: (bar) => {
    const { selected } = useUI.getState()
    if (bar.press('Duplicate') === false) return onlyOpenings(selected)
    // A door or a window goes into the hand of its own tool.
    if (selected.length === 1 && selected[0].kind === 'opening') return expect(useUI.getState().tool).toBe('opening')
    expect(usePlacing.getState().placing?.verb).toBe('Duplicate')
    cancelPlacing()
  },
  Delete: (bar) => {
    const { selected } = useUI.getState()
    bar.press('Delete')
    const { doc } = useHouse.getState()
    for (const { kind, id } of selected) expect(recordsOf(doc, kind)).not.toHaveProperty(id)
    expect(useUI.getState().selected).toEqual([])
  },
  Hide: (bar) => flagged(bar, 'Hide', 'hidden'),
  Lock: (bar) => flagged(bar, 'Lock', 'locked'),
  Repeat: (_bar, more) => {
    const { doc } = useHouse.getState()
    const { selected } = useUI.getState()
    if (more.press('Repeat') === false) return expect(repeatProblem(doc, selected)).not.toBeNull()
    const [{ kind, id }, ...others] = useUI.getState().selected
    expect([kind, others]).toEqual(['repeat', []])
    expect(useHouse.getState().doc.repeats[id].members).toHaveLength(selected.length)
    // Its numbers stand in More, which stays (rule 20).
    expect(useBar.getState().more).toBe(true)
  },
  'Save as part': (_bar, more) => {
    const before = useParts.getState().parts
    const { selected } = useUI.getState()
    if (more.press('Save as part') === false) return onlyOpenings(selected)
    expect(more.html()).toContain('aria-label="Part name"')
    more.press('Save')
    expect(more.html()).not.toContain('aria-label="Part name"')
    expect(useParts.getState().parts).toHaveLength(before.length + 1)
    useParts.setState({ parts: before })
  },
  Add: (_bar, more) => {
    more.press('Add to selection')
    expect(useStickyKeys.getState().add).toBe(true)
    more.press('Add to selection')
    expect(useStickyKeys.getState().add).toBe(false)
  },
  'Mirror ←→': (bar) => mirrored(bar, 'Mirror left to right'),
  'Mirror ↑↓': (bar) => mirrored(bar, 'Mirror front to back'),
  'Break apart': (bar, more) => {
    const { selection } = useUI.getState()
    ;(selection?.kind === 'repeat' ? more : bar).press('Break apart')
    if (selection) expect(useHouse.getState().doc.repeats).not.toHaveProperty(selection.id)
    expect(useHouse.getState().past.at(-1)?.label).toBe('Break apart')
  },
}

/** Doors and windows go where their wall goes, and nowhere by themselves. */
const onlyOpenings = (selected: readonly Selection[]) => {
  expect(selected.length).toBeGreaterThan(1)
  expect(selected.every(({ kind }) => kind === 'opening')).toBe(true)
}

function turned(bar: Shown, way: 'left' | 'right'): void {
  const { doc } = useHouse.getState()
  const { selected } = useUI.getState()
  if (bar.press(`Turn ${way}`) === false) return expect(canTurn(doc, selected)).toBe(false)
  const { doc: now, past } = useHouse.getState()
  // It looks the same however it is turned.
  if (selected.length === 1 && selected[0].kind === 'column') return expect(now).toBe(doc)
  expect(past.map(({ label }) => label)).toEqual([`Rotate ${selected.length} object${selected.length > 1 ? 's' : ''}`])
  // Back by the other button: as it was.
  bar.press(`Turn ${way === 'left' ? 'right' : 'left'}`)
  expect(now).not.toEqual(doc)
}

function flagged(bar: Shown, name: string, flag: keyof Flags): void {
  const before = selectedNow()
  const { selected } = useUI.getState()
  expect(before.every((one) => !one?.[flag])).toBe(true)
  bar.press(name)
  const { doc } = useHouse.getState()
  for (const { kind, id } of selected) expect((recordsOf(doc, kind) as Record<string, Flags>)[id][flag]).toBe(true)
}

function mirrored(bar: Shown, name: string): void {
  const { doc } = useHouse.getState()
  if (bar.press(name) === false) return onlyOpenings(useUI.getState().selected)
  expect(useHouse.getState().doc).not.toEqual(doc)
  expect(useHouse.getState().past).toHaveLength(1)
}

/** That a button which stood in no group is where it is now, and does there what it did. The thing is selected. */
export function expectLoose(option: string, loose: Record<string, Loose<never>>): void {
  expect(loose[option], `no place for ${option}`).toBeDefined()
  const { place, name = option } = loose[option]
  if (place === 'more') useBar.setState({ more: true })
  const html = typeof place === 'function' ? place() : markup(createElement(place === 'more' ? More : SelectionBar))
  expect(names(html)).toContain(name)
  const { press } = loose[option]
  if (press) press()
  else if (PRESSED[option]) {
    useBar.setState({ more: true })
    PRESSED[option](shown(createElement(SelectionBar)), shown(createElement(More)))
  }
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
  open: (house: HouseDoc, view: string) => void
  /** where the same views are gone through once more */
  again?: string
  settings: Record<string, Setting<Item>>
  loose: Record<string, Loose<Item>>
}

/** Goes through every line of those views. */
export function testCards<Item extends object>({ houses, of, now, open, again, settings, loose }: Cards<Item>): void {
  const openWith = (view: string, ready: Partial<Item> = {}) => {
    const made = structuredClone(houses[view])
    const item = Object.assign(of(made), structuredClone(ready))
    for (const [key, value] of Object.entries(ready)) if (value === undefined) Reflect.deleteProperty(item, key)
    open(made, view)
  }

  describe.each(Object.keys(houses))(again ? `%s, ${again}` : '%s', (view) => {
    const card = Object.entries(LISTS[view]).filter(([key]) => /^(card|more): /.test(key))

    it.each(card.flatMap(([key, options]) => options.map((option): [string, string] => [groupOf(key), option])))('%s: %s', async (group, option) => {
      const setting = settings[group] as Setting<Item> | undefined
      openWith(view, typeof setting?.ready === 'function' ? setting.ready(of(houses[view])) : setting?.ready)
      // What is the same for every kind (settingsFollow).
      const selection = useUI.getState().selected[0]
      if (group === 'Follow') return addAlong(selection, option)
      const follower = followerIn(useHouse.getState().doc, now())
      if (follower && followLine(follower, group, option)) return
      if (!setting) throw new Error(`no place for ${group}`)
      const before = plain(now())
      if (group === 'Texture') await loadCatalog()
      const old = plain(setting.old(now(), option))
      const set = await setting.set(option)
      expect(plain(now())).toEqual(set === false ? before : old)
      // What the new place says cannot be, the old card did not do either.
      if (set === false) expect(old).toEqual(before)
    })

    it.each(LISTS[view].card ?? [])('%s', (option) => {
      openWith(view, loose[option]?.ready)
      expectLoose(option, loose as Record<string, Loose<never>>)
    })
  })
}

/** What a kind that had its bar in v56 says otherwise now. */
const SAID: Record<string, string> = { 'Sizes and the rest': 'More', Add: 'Add to selection', '(colours)': 'Forest', 'Custom colour <color>': 'Custom colour', 'Scale <text>': 'Scale', 'Handrail: By itself': 'By itself' }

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
