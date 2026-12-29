// v57 (SPEC v57 rules 8 to 10): everything the game can place or paint with has one picture in its part's strip.
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COLUMN_SECTIONS, FREE_SHAPE_KINDS, OPENING_FILLS, OPENING_PRESETS, OPENING_PRESETS_LIST, OPENING_SHAPES, ROOF_STYLES } from '../../core/constants'
import { glassFixed, openingShape } from '../../core/openingShape'
import { NATURAL } from '../../core/finishes'
import { STREET_STYLES } from '../../core/streetStyle'
import { FURNITURE_KIND_IDS, FURNITURE_ROOMS, isPlantKind } from '../furniture/furnitureKinds'
import { plantShapes } from '../furniture/plantShapes'
import { panesShown } from '../openings/panesShown'
import { patchSpec } from '../openings/spec'
import { PRESET_MODES } from '../shapes/wallSnap'
import { FENCE_PICKS, GROUND_PICKS } from '../site/quickPicks'
import { STREET_STYLE_LABELS } from '../site/streetEdit'
import { DOOR_SPECS, GARDEN_PICTURES, FURNITURE_PICTURES, PART_PICTURES, WINDOW_SPECS } from './partPictures'
import { RAILING_PICTURES, STAIR_PICTURES, VOID_PICTURES } from './pictures'

const looks = (part: keyof typeof PART_PICTURES): string[] => PART_PICTURES[part].map(({ look }) => look)
const gardenNames = (group: string) => GARDEN_PICTURES.filter((picture) => picture.group === group).map(({ look, name }) => [look, name])

describe('the pictures of every part', () => {
  it('have each kind the game knows once', () => {
    const shapes = FREE_SHAPE_KINDS.filter((kind) => kind !== 'prism')
    const plants = FURNITURE_KIND_IDS.filter(isPlantKind).flatMap((kind) => {
      const own = plantShapes(kind)
      return own.length === 0 ? [`plant:${kind}`] : own.map((shape) => `plant:${kind}:${shape}`)
    })
    const finishes = Object.entries(NATURAL).flatMap(([family, kinds]) => Object.keys(kinds).map((kind) => `${family}:${kind}`))
    const known: Partial<Record<keyof typeof PART_PICTURES, string[]>> = {
      roof: [...ROOF_STYLES],
      column: [...COLUMN_SECTIONS],
      furniture: FURNITURE_KIND_IDS.filter((kind) => !isPlantKind(kind)),
      garden: [...GROUND_PICKS.map(({ kind }) => `ground:${kind}`), ...FENCE_PICKS.map(({ kind }) => `fence:${kind}`), ...plants, ...STREET_STYLES.map((style) => `street:${style}`)],
      shape: [...shapes, ...Object.keys(PRESET_MODES), 'knife:rectangle', 'knife:circle', 'knife:corners'],
      // The brush paints no ground and no glass: those are the garden's and the floor's.
      paint: finishes.filter((look) => !['lawn', 'gravel', 'paving', 'deck', 'water', 'glass'].includes(look.slice(look.indexOf(':') + 1))),
    }
    for (const [part, kinds] of Object.entries(known)) expect([part, looks(part as keyof typeof PART_PICTURES).sort()]).toEqual([part, kinds.sort()])
    // Every finish a floor can have is the floor's or the garden's.
    const floors = [...looks('floor').filter((look) => !look.startsWith('opening:')), ...gardenNames('Ground').map(([look]) => look.slice('ground:'.length))]
    expect(floors.sort()).toEqual(Object.keys(NATURAL.floor).sort())
  })

  it('name no two of a part alike, and no two files', () => {
    for (const all of Object.values(PART_PICTURES)) expect(new Set(all.map(({ name }) => name)).size).toBe(all.length)
    const files = [...Object.values(PART_PICTURES).flat(), ...STAIR_PICTURES, ...RAILING_PICTURES, ...VOID_PICTURES].flatMap(({ file }) => file ?? [])
    expect(new Set(files.map((file) => file.toLowerCase())).size).toBe(files.length)
  })

  it('go by the names the garden has today', () => {
    expect(gardenNames('Ground')).toEqual(GROUND_PICKS.map(({ kind, label }) => [`ground:${kind}`, label]))
    expect(gardenNames('Fences')).toEqual(FENCE_PICKS.map(({ kind, label }) => [`fence:${kind}`, label]))
    expect(gardenNames('Street')).toEqual(STREET_STYLE_LABELS.map(({ style, label }) => [`street:${style}`, label]))
  })

  it('stand together by the name one jumps to', () => {
    for (const all of Object.values(PART_PICTURES)) {
      const runs = all.map(({ group }) => group).filter((group, i, groups) => group !== groups[i - 1])
      expect(new Set(runs).size).toBe(runs.length)
    }
    expect([...new Set(FURNITURE_PICTURES.map(({ group }) => group))]).toEqual(FURNITURE_ROOMS.filter((room) => room !== 'Outdoor'))
  })

  // Made by scripts/part-pictures.mjs. Skipped until they are: the lists come first, so that the bar can be built on them.
  it.skip('find their files in public/pictures', () => {
    const missing = Object.values(PART_PICTURES).flat().filter(({ file }) => !existsSync(`public/pictures/${file}.webp`))
    expect(missing.map(({ file }) => file)).toEqual([])
  })
})

describe('what a picture of a door or a window lays', () => {
  const all = { ...DOOR_SPECS, ...Object.fromEntries(Object.entries(WINDOW_SPECS).map(([look, spec]) => [`window ${look}`, spec])) }

  it('is something its rules leave as it is, with every pane drawn', () => {
    for (const [look, spec] of Object.entries(all)) {
      expect([look, patchSpec(spec, { fill: spec.fill })]).toEqual([look, spec])
      expect([look, panesShown(spec)]).toEqual([look, spec.panes])
    }
  })

  it('takes in every size of today, every filling and every shape', () => {
    const specs = Object.values(all)
    for (const preset of OPENING_PRESETS_LIST) expect(specs).toContainEqual(OPENING_PRESETS[preset])
    expect(new Set(specs.map(({ fill }) => fill))).toEqual(new Set(OPENING_FILLS))
    expect(new Set(specs.map(openingShape))).toEqual(new Set(OPENING_SHAPES))
  })

  it('slides, for the glass door', () => {
    expect(glassFixed(DOOR_SPECS.glass)).toBe(false)
  })
})
