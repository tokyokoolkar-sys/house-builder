import { describe, expect, it } from 'vitest'
import { patternLimits } from '../../../core/facadePattern'
import { facadeLimits } from '../../../core/openingShape'
import { placeCopies } from '../pattern/placeCopies'
import { buildHints } from './hints'
import { PRESET_GROUPS, PRESETS, presetNamed, presetOf } from './presets'

/** a 4 × 3 m face with no openings */
const FACE = { length: 4, height: 3, openings: [] }

/** The copies each pattern preset lays on the face: across × up, a half-bond row one copy longer (cut at both ends). */
const EXPECTED: Record<string, number> = {
  // 25 cells of 0.16 m, 40 courses; half bond: 20 × 25 + 20 × 26
  Sawtooth: 1020,
  // 18 of 0.222 m, 40 courses: 20 × 18 + 20 × 19
  Wave: 740,
  // 9 of 0.444 m, 40 courses: 20 × 9 + 20 × 10
  'Hit-and-miss': 380,
  Stack: 18 * 40,
  // 13 blades at about 0.3 m, one 3 m row
  Fins: 13,
  Slats: 53,
  'Terracotta rods': 3 * 25,
  Perforated: 3,
  Mesh: 4,
  // 13 of 0.308 m, 10 rows: 5 × 13 + 5 × 14
  'Diamond tiles': 135,
  'Sawtooth tiles': 13 * 10,
  'Glass blocks': 20 * 15,
}

describe('the facade presets (SPEC v36 rule 10)', () => {
  const patterns = PRESETS.filter((preset) => 'make' in preset)

  it('lists the four groups in order, the old kinds first', () => {
    expect(PRESET_GROUPS).toEqual(['Simple', 'Brick', 'Shade', 'Relief'])
    expect(PRESETS.filter((p) => p.group === 'Simple').map((p) => p.name)).toEqual(['Louvres ↕', 'Louvres ↔', 'Screen', 'Boards'])
    expect(PRESETS.filter((p) => p.group === 'Brick').map((p) => p.name)).toEqual(['Sawtooth', 'Wave', 'Hit-and-miss', 'Stack'])
    expect(PRESETS.filter((p) => p.group === 'Shade').map((p) => p.name)).toEqual(['Fins', 'Slats', 'Terracotta rods', 'Perforated', 'Mesh'])
    expect(PRESETS.filter((p) => p.group === 'Relief').map((p) => p.name)).toEqual(['Diamond tiles', 'Sawtooth tiles', 'Glass blocks'])
  })

  it.each(patterns.map((p) => [p.name, p] as const))('%s is a whole pattern layer, named after itself, within every limit', (name, preset) => {
    if (!('make' in preset)) throw new Error('not a pattern')
    const facade = preset.make()
    expect(facade.kind).toBe('pattern')
    expect(facade.pattern?.preset).toBe(name)
    expect(patternLimits(facade.pattern!)).toEqual(facade.pattern)
    expect(facadeLimits(facade)).toEqual(facade)
    expect(presetOf(facade)).toBe(preset)
  })

  it.each(Object.entries(EXPECTED))('%s lays %i copies on a 4 × 3 m face', (name, count) => {
    const preset = presetNamed(name)
    if (!preset || !('make' in preset)) throw new Error(name)
    expect(placeCopies(preset.make().pattern!, FACE)).toHaveLength(count)
  })

  it('raises no "Hard to build" hint as picked', () => {
    for (const preset of PRESETS) if ('make' in preset) expect([preset.name, buildHints(preset.make().pattern!)]).toEqual([preset.name, []])
  })

  it('makes a new layer each time, so editing one never edits the next', () => {
    const preset = presetNamed('Wave')
    if (!preset || !('make' in preset)) throw new Error('Wave')
    const first = preset.make()
    first.pattern!.rules[0].max = 0
    expect(preset.make().pattern!.rules[0].max).toBe(0.05)
  })

  it('takes its numbers from the brief', () => {
    const make = (name: string) => {
      const preset = presetNamed(name)
      if (!preset || !('make' in preset)) throw new Error(name)
      return preset.make()
    }
    expect(make('Sawtooth')).toMatchObject({ gap: 0, pattern: { cell: { w: 0.16, h: 0.075, d: 0.12 }, fit: 'stretch', rowOffset: 0.5 } })
    expect(make('Sawtooth').pattern!.cell.parts[0]).toMatchObject({ kind: 'box', sx: 0.215, sy: 0.065, sz: 0.1, z: 0.04, yaw: 45, material: { kind: 'brick', color: '#b5603c' } })
    expect(make('Wave').pattern!.rules).toEqual([
      { property: 'push', driver: { kind: 'wave', direction: 25, length: 6, phase: 0 }, min: 0, max: 0.05, ease: 'inOut' },
      { property: 'turn', driver: { kind: 'wave', direction: 25, length: 6, phase: 0 }, min: 0, max: 20, ease: 'inOut' },
    ])
    expect(make('Hit-and-miss').pattern!.cell.parts[0]).toMatchObject({ x: -0.1125, sx: 0.215 })
    expect(make('Fins')).toMatchObject({ gap: 0.05, pattern: { cell: { w: 0.3, h: 3 }, fit: 'stretch' } })
    expect(make('Fins').pattern!.cell.parts[0]).toMatchObject({ sx: 0.05, sy: 3, sz: 0.3, material: { kind: 'aluminium', color: '#b9bec4' } })
    expect(make('Slats')).toMatchObject({ gap: 0.3 })
    expect(make('Slats').pattern!.cell.parts[0].material).toEqual({ kind: 'timber', color: '#9a6b43' })
    expect(make('Terracotta rods').pattern!.cell.parts[0].material).toEqual({ kind: 'terracotta', color: '#c46a3c' })
    expect(make('Perforated').pattern!.cell.parts[0]).toMatchObject({ kind: 'panel', holes: { shape: 'round', pitch: 0.02, open: 0.3 } })
    expect(make('Mesh').pattern!.cell.parts[0]).toMatchObject({ kind: 'mesh', sx: 0.99, sy: 2.99, sz: 0.005 })
    expect(make('Diamond tiles').pattern!.cell.parts[0]).toMatchObject({ roll: 45, z: 0, sx: 0.21 })
    expect(make('Sawtooth tiles').pattern!.cell.parts[0]).toMatchObject({ kind: 'wedge', sx: 0.3, sy: 0.3, sz: 0.1, z: 0.05 })
    expect(make('Glass blocks')).toMatchObject({ gap: 0, pattern: { atOpenings: 'skip', cell: { w: 0.2, h: 0.2, d: 0.08 } } })
    expect(make('Glass blocks').pattern!.cell.parts[0].material).toEqual({ kind: 'glass', color: '#dfe9ef' })
  })

  it('names an old kind by its entry, and an unnamed pattern by none', () => {
    expect(presetOf({ kind: 'louvreH', gap: 0, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: 'chalk' } })?.name).toBe('Louvres ↔')
    expect(presetOf(undefined)).toBeUndefined()
  })
})
