// v47 (SPEC v47 rule 3): the defaults, read from the real catalog list.
import { describe, expect, it } from 'vitest'
import list from '../catalog/catalog.json'
import type { CatalogEntry } from '../catalog/catalogList'
import { hexDefault, hexTiled } from './hexRules'

const entries = list as CatalogEntry[]
const entry = (id: string): CatalogEntry => {
  const found = entries.find((e) => e.id === id)
  if (!found) throw new Error(`${id} is not in the list`)
  return found
}

describe('hexDefault (SPEC v47 rule 3)', () => {
  it.each(['aerial_asphalt_01', 'cracked_concrete', 'white_stucco', 'coast_sand_01', 'gravel_floor', 'snow_02', 'forest_floor', 'rock_face'])(
    '%s, a stochastic texture, starts on and turns',
    (id) => expect(hexDefault(entry(id))).toEqual({ on: true, turns: true }),
  )

  it.each(['red_brick', 'wood_floor_deck', 'castle_brick_01'])('%s, laid in units (a grid category), starts off', (id) => {
    expect(hexDefault(entry(id)).on).toBe(false)
  })

  it.each(['concrete_block_wall', 'concrete_tiles', 'patterned_concrete_pavers', 'castle_wall_slates', 'ribbed_concrete_wall'])(
    '%s, a stochastic category with units in its tags, starts off',
    (id) => expect(hexDefault(entry(id)).on).toBe(false),
  )

  it.each(['rock_wall_05', 'medieval_wall_01', 'stone_wall', 'concrete_slab_wall'])('%s, laid stone or slabs by its id, starts off', (id) => {
    expect(hexDefault(entry(id)).on).toBe(false)
  })

  it.each(['clean_asphalt', 'coral_ground_02'])('%s: "course" (coarse) and "coastline" are not units', (id) => {
    expect(hexDefault(entry(id)).on).toBe(true)
  })

  it.each(['brushed_concrete', 'marble_rock_01', 'muddy_tracks', 'grooved_concrete_driveway', 'concrete_layers'])(
    '%s has a direction: on, shifting only',
    (id) => expect(hexDefault(entry(id))).toEqual({ on: true, turns: false }),
  )

  it('the hand lists from the borderline sheet win over the rule (SPEC v47 rule 16)', () => {
    expect(hexDefault(entry('plaster_stone_wall_01'))).toEqual({ on: true, turns: true })
    expect(hexDefault(entry('concrete_wall_001')).on).toBe(false)
    expect(hexDefault(entry('plaster_stone_wall_02')).on).toBe(false)
  })

  it('a fabric starts off', () => {
    const fabric = entries.find((e) => e.categories.includes('fabric'))!
    expect(hexDefault(fabric).on).toBe(false)
  })

  it('no grid-category texture starts on', () => {
    const grid = ['brick', 'tiles', 'wood', 'raw wood', 'roofing', 'bark', 'metal', 'cobblestone', 'leather', 'fabric']
    expect(entries.filter((e) => e.categories.some((c) => grid.includes(c)) && hexDefault(e).on)).toEqual([])
  })

  it('takes 274 of the 885 textures as on (a guard against a rule changed by accident)', () => {
    expect(entries).toHaveLength(885)
    expect(entries.filter((e) => hexDefault(e).on)).toHaveLength(274)
  })
})

describe('hexTiled (SPEC v47 rule 1)', () => {
  const texture = (id: string, hex?: boolean) => ({ id, scale: 1, turn: 0 as const, ...(hex === undefined ? {} : { hex }) })

  it('follows the default while the switch is unset', () => {
    expect(hexTiled(texture('cracked_concrete'), entry('cracked_concrete'))).toBe(true)
    expect(hexTiled(texture('red_brick'), entry('red_brick'))).toBe(false)
  })

  it('takes the switch as set, either way', () => {
    expect(hexTiled(texture('cracked_concrete', false), entry('cracked_concrete'))).toBe(false)
    expect(hexTiled(texture('red_brick', true), entry('red_brick'))).toBe(true)
  })
})
