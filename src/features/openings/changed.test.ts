// SPEC v57 rules 9, 14 and 26 at a corner: a window round a corner is two, or one more for each wall it goes on into. Whatever is typed,
// pulled or picked, of one half or of several openings, it is one window still, or nothing of it changed.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import { ofHeight, ofSill } from './arrowEdit'
import { placedOf, widenedAt, type Ask } from './changed'
import { chainOf } from './corner'
import { changeOpenings, patchOpenings } from './edit'

const doc = () => useHouse.getState().doc
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const half = (id: Id, wallId: Id, offset: number, width: number): Opening => ({
  id, wallId, offset, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(OPENING_PRESETS.windowSmall), width, height: 1.2, sill: 1,
}) // prettier-ignore

/** A window round one corner (a, b), and beside it one alone (z). */
function corner(): HouseDoc {
  const house = docWith({ h: [0, 0, 4, 0], v: [4, 0, 4, 4] })
  for (const one of [half('a', 'h', 3.4, 1.2), half('b', 'v', 0.6, 1.2), half('z', 'v', 3, 0.8)]) house.openings[one.id] = one
  return house
}
/** One round two corners, whose middle part (a) goes from the one to the other. */
function roundTheRoom(): HouseDoc {
  const house = docWith({ h: [0, 0, 4, 0], v: [4, 0, 4, 4], l: [0, 4, 0, 0] })
  for (const one of [half('a', 'h', 2, 4), half('b', 'v', 0.6, 1.2), half('c', 'l', 3.5, 1)]) house.openings[one.id] = one
  return house
}
const load = (house: HouseDoc) => {
  useHouse.getState().load(house)
  useUI.setState({ toasts: [], viewing: null })
}
const at = (ids: readonly Id[], edge: 'start' | 'end', width: number) => changeOpenings('Resize', ids, (own, house) => widenedAt(house, own, edge, width))

beforeEach(() => load(corner()))

describe('a width typed at a side', () => {
  it('moves that side, and at the corner the other one', () => {
    at(['a'], 'start', 2)
    expect(doc().openings.a).toMatchObject({ width: 2, offset: 3 })
    at(['a'], 'end', 1)
    expect(doc().openings.a).toMatchObject({ width: 1, offset: 3.5 })
    at(['b'], 'start', 0.8)
    expect(doc().openings.b).toMatchObject({ width: 0.8, offset: 0.4 })
    expect(chainOf(doc(), 'a').sort()).toEqual(['a', 'b'])
    expect(toasts()).toEqual([])
  })

  it('of the part from corner to corner changes nothing and says why', () => {
    load(roundTheRoom())
    at(['a'], 'end', 2)
    expect(doc()).toEqual(roundTheRoom())
    expect(toasts()).toEqual([expect.stringContaining('from corner to corner')])
  })
})

it('a height or a height above the floor typed for one half is the other\'s too', () => {
  changeOpenings('Resize', ['b'], (own) => ({ ...placedOf(own), spec: ofHeight(own, 1.5) }))
  changeOpenings('Resize', ['b'], (own) => ({ ...placedOf(own), spec: { ...ofSill(own, 0.7) } }))
  expect(doc().openings.a).toMatchObject({ height: doc().openings.b.height, sill: 0.7 })
  expect(doc().openings.z).toMatchObject({ height: 1.2, sill: 1 })
})

const ASKS: Record<string, Ask> = {
  'wider at one side': (own, house) => widenedAt(house, own, 'end', own.width + 0.3),
  'wider at the other': (own, house) => widenedAt(house, own, 'start', own.width + 0.3),
  'much wider': (own, house) => widenedAt(house, own, 'end', 3.2),
  narrower: (own, house) => widenedAt(house, own, 'start', 0.5),
  higher: (own) => ({ ...placedOf(own), spec: ofHeight(own, own.height + 0.4) }),
  'too high': (own) => ({ ...placedOf(own), spec: ofHeight(own, 4) }),
  lower: (own) => ({ ...placedOf(own), spec: ofSill(own, 0.2) }),
}
describe.each<[string, () => HouseDoc]>([
  ['round one corner', corner],
  ['round a room', roundTheRoom],
])('%s', (_, house) => {
  it.each(Object.keys(ASKS))('%s: it is one window still, or none of it changed', (name) => {
    const all = Object.keys(house().openings)
    const sets = [...all.map((id) => [id]), all, [...all].reverse(), all.slice(0, 2)]
    for (const ids of sets) {
      load(house())
      changeOpenings('Resize', ids, ASKS[name])
      const chain = chainOf(house(), 'a').sort()
      expect([ids, chainOf(doc(), 'a').sort()]).toEqual([ids, chain])
      // One sill and one head, as before.
      expect(new Set(chain.map((id) => doc().openings[id].sill)).size).toBe(1)
      expect(new Set(chain.map((id) => doc().openings[id].height)).size).toBe(1)
      const changed = chain.filter((id) => JSON.stringify(doc().openings[id]) !== JSON.stringify(house().openings[id]))
      if (toasts().length > 0 && ids.every((id) => chain.includes(id))) expect([ids, changed]).toEqual([ids, []])
      expect(toasts().length).toBeLessThanOrEqual(1)
      expect(useHouse.getState().past.length).toBeLessThanOrEqual(1)
    }
  })
})

it('one that has no room stays, and those beside it change', () => {
  // z has no room to grow to 1.9 m: the wall ends.
  at(['a', 'b', 'z'], 'end', 1.9)
  expect([doc().openings.a.width, doc().openings.b.width, doc().openings.z.width]).toEqual([1.9, 1.9, 0.8])
  expect(toasts()).toEqual([expect.stringMatching(/^1 of 3 stays as it was: /)])
})

it('one that needs the room another makes gets it, in whatever order they were selected', () => {
  const width = (id: Id) => doc().openings[id].width
  for (const ids of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) {
    const house = docWith({ w: [0, 0, 10, 0] })
    // b makes room for a; c is past the end of its wall with 1.8 m.
    for (const one of [half('a', 'w', 2, 0.8), half('b', 'w', 4, 3), half('c', 'w', 9.4, 0.8)]) house.openings[one.id] = one
    load(house)
    changeOpenings('Edit', [...ids], (own) => ({ ...placedOf(own), spec: { ...placedOf(own).spec, width: 1.8 } }))
    expect([ids, width('a'), width('b'), width('c')]).toEqual([ids, 1.8, 1.8, 0.8])
    expect(toasts()).toEqual([expect.stringMatching(/^1 of 3 stays as it was: /)])
    expect(useHouse.getState().past).toHaveLength(1)
  }
})

it('of a corner window what More sets is of the half it is set on, as in its card', () => {
  patchOpenings('a', { style: 'modern' })
  expect([doc().openings.a.style, doc().openings.b.style]).toEqual(['modern', 'classic'])
})
