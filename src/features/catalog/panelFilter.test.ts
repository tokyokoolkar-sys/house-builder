// v40 (SPEC v40 rule 8): what the texture panel shows: its chips, the one it opens on, and the search.
import { describe, expect, it } from 'vitest'
import type { CatalogEntry } from './catalogList'
import { ALL, chipLabel, chipsFor, matches, openingChip, shownEntries, USED } from './panelFilter'

const entry = (id: string, name: string, categories: string[], tags: string[] = []): CatalogEntry => ({
  id,
  name,
  categories,
  tags,
  size: [1, 1],
  mean: [0.5, 0.5, 0.5],
  files: ['a', 'b', 'c'],
})

const LIST = [
  entry('red_brick', 'Red Brick', ['brick', 'wall', 'man made'], ['red', 'old']),
  entry('wood_floor', 'Wood Floor', ['floor', 'wood', 'man made'], ['planks', 'oak']),
  entry('roof_tiles', 'Roof Tiles', ['roofing', 'man made'], ['clay']),
  entry('brick_wall_02', 'Brick Wall 02', ['brick', 'wall'], ['grey']),
  entry('moon_rock', 'Moon Rock', ['collection: moon', 'rock'], []),
]

describe('the chips', () => {
  it('All first, then the categories by how many textures they hold (ties by name)', () => {
    expect(chipsFor(LIST, []).map((chip) => [chip.key, chip.count])).toEqual([
      [ALL, 5],
      ['man made', 3],
      ['brick', 2],
      ['wall', 2],
      ['collection: moon', 1],
      ['floor', 1],
      ['rock', 1],
      ['roofing', 1],
      ['wood', 1],
    ])
  })

  it('"Used in this house" first when the house uses any listed id, counting those', () => {
    const chips = chipsFor(LIST, ['wood_floor', 'red_brick', 'not_listed'])
    expect(chips[0]).toEqual({ key: USED, label: 'Used in this house', count: 2 })
    expect(chips[1].key).toBe(ALL)
    expect(chipsFor(LIST, ['not_listed'])[0].key).toBe(ALL)
  })

  it('reads a category as a label', () => {
    expect(chipLabel('man made')).toBe('Man made')
    expect(chipLabel('collection: moon')).toBe('Collection: moon')
    expect(chipLabel(ALL)).toBe('All')
    expect(chipLabel(USED)).toBe('Used in this house')
  })

  it('opens on the part’s own: wall, floor, roofing, else All; All when the list has none of it', () => {
    const chips = chipsFor(LIST, [])
    expect(openingChip('wall', chips)).toBe('wall')
    expect(openingChip('floor', chips)).toBe('floor')
    expect(openingChip('roof', chips)).toBe('roofing')
    expect(openingChip('trim', chips)).toBe(ALL)
    expect(openingChip('stair', chips)).toBe(ALL)
    expect(openingChip('wall', chipsFor(LIST.slice(1, 3), []))).toBe(ALL)
  })

  it('opens for the brush (no part) on "Used in this house" when the house uses any, else All (SPEC v41)', () => {
    expect(openingChip(null, chipsFor(LIST, []))).toBe(ALL)
    expect(openingChip(null, chipsFor(LIST, [LIST[1].id]))).toBe(USED)
  })
})

describe('the search (every word in the name or the tags, any case)', () => {
  it('matches on the name or a tag, every word', () => {
    expect(matches(LIST[0], 'brick')).toBe(true)
    expect(matches(LIST[0], 'RED old')).toBe(true)
    expect(matches(LIST[0], 'red grey')).toBe(false)
    expect(matches(LIST[1], 'oak')).toBe(true)
    expect(matches(LIST[1], '  ')).toBe(true)
    // A category alone is not a match: the chips are for that.
    expect(matches(LIST[0], 'man')).toBe(false)
  })

  it('matches part of a word', () => {
    expect(matches(LIST[1], 'plank')).toBe(true)
    expect(matches(LIST[0], 'bri')).toBe(true)
  })
})

describe('what is shown', () => {
  it('the chip’s textures that match, in list order', () => {
    expect(shownEntries(LIST, 'brick', '', []).map((e) => e.id)).toEqual(['red_brick', 'brick_wall_02'])
    expect(shownEntries(LIST, 'brick', 'grey', []).map((e) => e.id)).toEqual(['brick_wall_02'])
    expect(shownEntries(LIST, ALL, 'tiles', []).map((e) => e.id)).toEqual(['roof_tiles'])
    expect(shownEntries(LIST, USED, '', ['wood_floor', 'moon_rock']).map((e) => e.id)).toEqual(['wood_floor', 'moon_rock'])
    expect(shownEntries(LIST, 'roofing', 'brick', [])).toEqual([])
  })
})
