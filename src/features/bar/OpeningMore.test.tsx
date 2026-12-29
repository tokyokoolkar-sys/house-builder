// SPEC v57 rules 19 and 25: More of doors and windows, of one and of several.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { patchOpenings, setOpeningDepth } from '../openings/edit'
import { docWith } from '../walls/testDocs'
import { MIXED } from './mixed'
import { OpeningMore } from './OpeningMore'

const doc = () => useHouse.getState().doc
const opening = (id: string, offset: number, patch: Partial<Opening> = {}): Opening => ({
  id, wallId: 'w', offset, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(OPENING_PRESETS.windowSmall), ...patch,
}) // prettier-ignore

function load(...openings: Opening[]): HouseDoc {
  const house = docWith({ w: [0, 0, 20, 0] })
  for (const one of openings) house.openings[one.id] = one
  useHouse.getState().load(house)
  return house
}

/** A server render reads the store's first state: the current one is poured into it. */
function html(ids: readonly string[]): string {
  const first = useHouse.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useHouse.getState())
  const markup = renderToStaticMarkup(<OpeningMore id={ids[ids.length - 1]} ids={ids.length > 1 ? ids : undefined} />)
  Object.assign(first, saved)
  return markup
}

/** A group's buttons, by its name: each one's words, and whether it is lit or cannot be pressed. */
function group(markup: string, label: string) {
  const [, rest = ''] = markup.split(`>${label}<`)
  const [own] = rest.split('</fieldset>')
  return [...own.matchAll(/<button([^>]*)>(?:<span[^>]*><\/span>)?([^<]*)<\/button>/g)].map(([, attributes, name]) => ({ name, lit: attributes.includes('aria-pressed="true"'), off: / disabled=""/.test(attributes) }))
}
const lit = (markup: string, label: string) => group(markup, label).filter((one) => one.lit).map(({ name }) => name)

beforeEach(() => useUI.setState({ toasts: [], viewing: null }))

describe('of one', () => {
  it('a window has its filling, shape, frame, panes, glass and depth', () => {
    load(opening('a', 3, { style: 'modern', panes: { across: 3, down: 2 }, width: 1.8 }))
    const markup = html(['a'])
    expect([lit(markup, 'Filling'), lit(markup, 'Shape'), lit(markup, 'Frame'), lit(markup, 'Panes across'), lit(markup, 'Panes down'), lit(markup, 'Depth')]).toEqual([['Glass'], ['Straight'], ['Thin'], ['3'], ['2'], ['Middle']])
    for (const label of ['Pattern', 'Tint', 'Frosted', 'Thickness']) expect(markup).toContain(`>${label}<`)
    // One that is not low has nothing to say of sliding (SPEC v25 V9).
    expect(markup).not.toContain('>Opens<')
  })

  it('a door has no glass to say, and cannot be round', () => {
    load(opening('a', 3, OPENING_PRESETS.door))
    const markup = html(['a'])
    for (const label of ['Frame', 'Panes across', 'Tint', 'Thickness', 'Opens']) expect(markup).not.toContain(`>${label}<`)
    expect(group(markup, 'Shape').filter(({ off }) => off).map(({ name }) => name)).toEqual(['Round'])
  })

  it('offers the panes it has room for (SPEC v21 rule P1)', () => {
    load(opening('a', 3, { width: 0.3, height: 1.6 }), opening('b', 8, { width: 3, height: 1.6 }))
    const offered = (id: string) => group(html([id]), 'Panes across').filter(({ off }) => !off).map(({ name }) => Number(name))
    expect(offered('a')).toEqual([1, 2, 3, 4])
    expect(offered('b')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })
})

describe('of several', () => {
  it('says Mixed where they differ, and lights what they share', () => {
    load(opening('a', 3, { style: 'modern' }), opening('b', 8, { unit: { kind: 'triple' }, depth: 'left' }))
    const markup = html(['a', 'b'])
    expect([lit(markup, 'Filling'), lit(markup, 'Frame'), lit(markup, 'Thickness'), lit(markup, 'Depth')]).toEqual([['Glass'], [], [], []])
    expect(markup.split(`>${MIXED}<`)).toHaveLength(4)
    // What layers there are is said of one thickness only.
    expect(markup).not.toContain('mm:')
  })

  it('a change goes to each, from its own, in one step', () => {
    load(opening('a', 3, { panes: { across: 1, down: 2 } }), opening('b', 8, { panes: { across: 2, down: 1 } }), opening('d', 12, OPENING_PRESETS.door))
    patchOpenings(['a', 'b'], (own) => ({ panes: { ...own.panes, across: 3 } }))
    expect([doc().openings.a.panes, doc().openings.b.panes]).toEqual([{ across: 3, down: 2 }, { across: 3, down: 1 }])
    setOpeningDepth(['a', 'b', 'd'], 'right')
    expect(Object.values(doc().openings).map(({ depth }) => depth)).toEqual(['right', 'right', 'right'])
    expect(useHouse.getState().past).toHaveLength(2)
  })

  it('a door among them asked to be round stays, and one message says so', () => {
    load(opening('a', 3), opening('d', 8, OPENING_PRESETS.door))
    patchOpenings(['a', 'd'], { shape: 'round' })
    expect([doc().openings.a.shape, doc().openings.d.shape]).toEqual(['round', undefined])
    expect(useUI.getState().toasts.map(({ message }) => message)).toEqual(['1 of 2 stays as it was: Doors are rect or arch'])
  })
})
