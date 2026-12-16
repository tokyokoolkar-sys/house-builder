import { describe, expect, it } from 'vitest'
import type { Facade, Site, Wall } from '../../../core/types'
import { buildHints, faceBearing, faceCompass, facadeHints, shadeHint } from './hints'
import { presetNamed } from './presets'

/** A 4 m straight wall whose left face looks toward a plan bearing (clockwise from plan -z). */
function facing(bearing: number): Pick<Wall, 'a' | 'b' | 'bulge'> {
  const t = (bearing * Math.PI) / 180
  // The left normal of a→b is (dz, -dx); make it (sin t, -cos t).
  return { a: { x: 0, z: 0 }, b: { x: 4 * Math.cos(t), z: 4 * Math.sin(t) }, bulge: 0 }
}
const site = (latitude: number, north = 0): Site => ({ latitude, north })
const make = (name: string): Facade => {
  const preset = presetNamed(name)
  if (!preset || !('make' in preset)) throw new Error(name)
  return preset.make()
}
const old = (kind: 'louvreV' | 'louvreH'): Facade => ({ kind, gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: 'chalk' } })
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

describe("the face's compass direction (SPEC v36 rule 12)", () => {
  it.each(POINTS.map((name, i) => [name, i * 45] as const))('a face looking %s, north up the plan', (name, bearing) => {
    expect(faceCompass(facing(bearing), 'left', site(35))).toBe(name)
    // The right face looks the other way.
    expect(faceCompass(facing(bearing), 'right', site(35))).toBe(POINTS[(POINTS.indexOf(name) + 4) % 8])
  })

  it("turns with the site's north: north 90° makes a face looking plan-east look north", () => {
    expect(faceBearing(facing(90), 'left', 90)).toBeCloseTo(0, 9)
    expect(faceCompass(facing(0), 'left', site(35, 90))).toBe('W')
  })
})

describe('shade hints in both hemispheres (SPEC v36 rule 12)', () => {
  const cases: [string, Facade, string, number, string | null][] = [
    ['rods on an east face', make('Terracotta rods'), 'E', 35, 'East face: vertical fins suit'],
    ['rods on a west face, south', make('Terracotta rods'), 'W', -35, 'West face: vertical fins suit'],
    ['louvres ↔ on a west face', old('louvreH'), 'W', 35, 'West face: vertical fins suit'],
    ['rods on a south face', make('Terracotta rods'), 'S', 35, null],
    ['fins on the south face, north', make('Fins'), 'S', 35, 'Sun side: horizontal shading suits'],
    ['fins on the north face, south', make('Fins'), 'N', -35, 'Sun side: horizontal shading suits'],
    ['fins on the south face, south', make('Fins'), 'S', -35, null],
    ['fins on the north face, north', make('Fins'), 'N', 35, null],
    ['fins on an east face', make('Fins'), 'E', 35, null],
    ['slats on the sun side', make('Slats'), 'S', 35, 'Sun side: horizontal shading suits'],
    ['louvres ↕ on the sun side', old('louvreV'), 'N', -20, 'Sun side: horizontal shading suits'],
    ['a perforated sheet', make('Perforated'), 'W', 35, null],
    ['a brick pattern', make('Stack'), 'E', 35, null],
    ['fins on the equator', make('Fins'), 'S', 0, null],
  ]
  it.each(cases)('%s', (_, facade, compass, latitude, hint) => {
    expect(shadeHint(facade, compass, latitude)).toBe(hint)
  })

  it('slats laid horizontal count as horizontal shading', () => {
    const slats = make('Slats')
    const part = slats.pattern!.cell.parts[0]
    slats.pattern!.cell.parts[0] = { ...part, sx: 3, sy: 0.045 }
    expect(shadeHint(slats, 'E', 35)).toBe('East face: vertical fins suit')
  })

  it('the card gets the compass line and the hint together', () => {
    expect(facadeHints(make('Fins'), facing(180), 'left', site(35))).toEqual({ compass: 'S', lines: ['Sun side: horizontal shading suits'] })
  })
})

describe('"Hard to build" (SPEC v36 rule 12)', () => {
  it('brick pushed past half the cell depth (the Wave preset pushed to 90 mm on its 100 mm cell); 50 mm is fine', () => {
    const p = make('Wave').pattern!
    expect(buildHints(p)).toEqual([])
    p.rules[0].max = 0.09
    expect(buildHints(p)).toEqual(['Hard to build: brick pushed out past half the cell depth'])
  })

  it('brick turned past 20°, either way', () => {
    const p = make('Stack').pattern!
    p.rules = [{ property: 'turn', driver: { kind: 'constant', value: 1 }, min: -25, max: 0, ease: 'linear' }]
    expect(buildHints(p)).toEqual(['Hard to build: brick turned past 20°'])
    p.rules[0].min = -20
    expect(buildHints(p)).toEqual([])
  })

  it('turns that add past 20° together count', () => {
    const p = make('Stack').pattern!
    const turn = { property: 'turn' as const, driver: { kind: 'height' as const }, min: 0, max: 15, ease: 'linear' as const }
    p.rules = [turn, { ...turn }]
    expect(buildHints(p)).toEqual(['Hard to build: brick turned past 20°'])
  })

  it('says nothing for parts that are not brick', () => {
    const p = make('Fins').pattern!
    p.rules = [{ property: 'turn', driver: { kind: 'height' }, min: 0, max: 60, ease: 'linear' }]
    expect(buildHints(p)).toEqual([])
  })
})
