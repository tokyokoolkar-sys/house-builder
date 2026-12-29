// For the settings tests (SPEC v57 rule 36): what v56 had on the cards of a thing made by Follow and of one that can be followed. It is the same for
// every kind and stands in More (rule 20), so settingsKit goes through it for each view that has it.
import { createElement } from 'react'
import { expect } from 'vitest'
import { patched } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { Follower, FollowPair, HouseDoc, Id, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { derive } from '../follow/derive'
import { follow, prospective } from '../follow/followEdit'
import { partsOf } from '../follow/links'
import { PAIRS, PAIRS_OF, type SourceKind } from '../follow/pairs'
import { useBar } from './barStore'
import { More } from './More'
import { pressIn, typeIn } from './settingsPress'
import { open } from './testBar'

const doc = () => useHouse.getState().doc

/** More, open. */
export function more() {
  useBar.setState({ more: true })
  return createElement(More)
}

/** The house with what a press under "Add along it" makes of `source`. */
export function madeBy(house: HouseDoc, pair: FollowPair, source: Id): HouseDoc {
  open(structuredClone(house))
  expect(follow(pair, source)).toBe(true)
  return doc()
}

/** The follower whose part a thing is, by the house. */
export const followerIn = (house: HouseDoc, part: object | undefined): Follower | undefined => (part && 'follower' in part ? house.followers?.[part.follower as Id] : undefined)

const NUMBERS: Record<string, string> = { Inset: 'inset', Width: 'width', Depth: 'depth', 'Set out': 'setOut', 'Set in': 'setIn', Spacing: 'spacing' }
const OTHER = 1.05

/** A group of the card of a follower's part; false when it is the thing's own. */
export function followLine(follower: Follower, group: string, option: string): boolean {
  const { id, pair, source } = follower
  const now = () => doc().followers?.[id]
  const becomes = (patch: Record<string, unknown>) => expect(now()).toEqual(JSON.parse(JSON.stringify({ ...follower, ...patch })))
  // Where what is made can be followed itself, the list has the lines of what that made as well: a floor over the floor along a wall.
  if (group.startsWith('Follows: ') && group.slice('Follows: '.length).toLowerCase() !== PAIRS[pair].source) return false
  if (group.startsWith('Follows: ')) {
    const part = partsOf(doc(), follower)[0]
    pressIn(more(), group, option)
    if (option === 'Select source') expect(useUI.getState().selection).toEqual({ kind: PAIRS[pair].source, id: source })
    else {
      expect(option).toBe('Unlink')
      expect(now()).toBeUndefined()
      expect(Object.values(doc()[({ floor: 'floors', roof: 'roofs', column: 'columns', railing: 'railings' } as const)[PAIRS[pair].makes]])).toContainEqual(patched(part, { follower: undefined }))
    }
  } else if (group === 'Side' && 'side' in follower) {
    pressIn(more(), group, option)
    becomes({ side: option === 'Side A' ? 'left' : 'right' })
  } else if (group === 'Along' && 'side' in follower) {
    pressIn(more(), group, option)
    becomes({ run: option === 'Whole run' ? true : undefined })
  } else if (group === 'Style' && pair === 'wall-roof') {
    // Shed is greyed where the canopy is not along one straight wall.
    const shed = option === 'Shed' && (derive(doc(), { ...follower, style: 'shed' }).parts[0] as { style?: string } | undefined)?.style === 'shed'
    if (pressIn(more(), group, option) === false) expect(shed).toBe(false)
    becomes({ style: shed ? 'shed' : undefined })
  } else if (NUMBERS[group] in follower) {
    typeIn(more(), group, OTHER)
    becomes({ [NUMBERS[group]]: OTHER })
  } else return false
  return true
}

/** "Follow" of v56, now "Add along it": it is made as it was then and its parts are selected, or the button says why not. */
export function addAlong({ kind, id }: Selection, option: string): void {
  const pair = PAIRS_OF[kind as SourceKind].find((one) => (PAIRS[one].step ?? PAIRS[one].label) === option)!
  const before = Object.keys(doc().followers ?? {})
  if (pressIn(more(), 'Add along it', PAIRS[pair].label) === false) return expect(derive(doc(), prospective(doc(), pair, id)).parts).toEqual([])
  const added = Object.values(doc().followers ?? {}).filter((one) => !before.includes(one.id))
  expect(added).toEqual([{ ...prospective(doc(), pair, id), id: added[0]?.id }])
  expect(useUI.getState().selected).toEqual(partsOf(doc(), added[0]).map((part) => ({ kind: PAIRS[pair].makes, id: part.id })))
}
