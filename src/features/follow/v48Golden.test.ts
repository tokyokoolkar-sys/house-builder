// v48 (Right when): a house with no followers is as it was. Opening it, saving it and committing to it go through the
// follower code (the store settles followers on every commit, an opened house drops stale ones), and none of it may
// change a thing: the public reference houses, every json in reference/ and the big test house.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { docText, parseDoc } from '../../core/save'
import type { HouseDoc } from '../../core/types'
import { bigHouse } from '../../dev/bigHouse'
import { referenceHouses } from '../../dev/referenceHouses'
import { dropStaleFollowers } from './links'
import { settleFollowers } from './settle'

const folder = new URL('../../../reference/', import.meta.url)
const files = readdirSync(folder).filter((name) => name.endsWith('.json'))
const houses: [string, HouseDoc][] = [
  ...Object.entries(referenceHouses()),
  ['big house', bigHouse()],
  ...files.map((name): [string, HouseDoc] => [name, parseDoc(readFileSync(new URL(name, folder), 'utf8')) as HouseDoc]),
]

describe('a house with no followers is as it was (v48 golden)', () => {
  it.each(houses)('%s', (_name, house) => {
    expect(house).not.toBeInstanceOf(Error)
    expect(Object.keys(house.followers ?? {})).toHaveLength(0)
    // Saved and opened again: the same house.
    expect(parseDoc(docText(house))).toEqual(house)
    // A commit's settle, and an opened house's drop of stale followers: nothing.
    const settled = structuredClone(house)
    settleFollowers(house, settled)
    expect(settled).toEqual(house)
    const opened = structuredClone(house)
    dropStaleFollowers(opened)
    expect(opened).toEqual(house)
  })
})
