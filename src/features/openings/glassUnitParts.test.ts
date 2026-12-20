// v34 (SPEC v34 rules 3-6, 10): an opening's glass unit as parts: panes, spacers and bars.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { GlassUnit, HouseDoc, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { leftNormalAt, tangentAt } from '../walls/arc'
import { cornerCuts } from './corner'
import { DEFAULT_SITE, openingParts, openingSite, SPACER_WIDTH, type OpeningPart, type OpeningSite } from './openingModel'

const of = (parts: OpeningPart[], material: OpeningPart['material']) => parts.filter((part) => part.material === material)
const window: OpeningSpec = { ...OPENING_PRESETS.windowSmall, width: 1.2, height: 1.2 }
const DOUBLE: GlassUnit = { kind: 'double' }
const TRIPLE: GlassUnit = { kind: 'triple' }
/** A frame set to the left face of a 15 cm wall: 8 cm deep, its centre 5.5 cm off the line. */
const RECESSED: OpeningSite = openingSite({}, { depth: 'left' })
/** The glazing bars of a frame centred in a 15 cm wall: the frame parts less deep than the 19 cm frame. */
const bars = (parts: OpeningPart[]) => of(parts, 'frame').filter((part) => part.size[2] < DEFAULT_SITE.frameDepth - 1e-9)

describe('Thin draws exactly as before (SPEC v34 rules 3, 11)', () => {
  const shapes: [string, OpeningSpec][] = [
    ['a rectangle', window],
    ['a rectangle with bars', { ...window, panes: { across: 3, down: 2 } }],
    ['an arch', { ...window, shape: 'arch', panes: { across: 2, down: 2 } }],
    ['a round window', { ...window, shape: 'round', height: 1.2 }],
    ['a modern window', { ...window, style: 'modern', panes: { across: 2, down: 1 } }],
  ]
  it.each(shapes)('%s: the same parts with Thin as with no unit, one 1 cm pane on the frame centre', (_name, spec) => {
    for (const site of [DEFAULT_SITE, RECESSED]) {
      const before = openingParts(spec, false, site)
      expect(openingParts(spec, false, site, undefined, { kind: 'thin' })).toEqual(before)
      const glass = of(before, 'glass')
      expect(glass).toHaveLength(1)
      expect(glass[0].size[2]).toBe(0.01)
      expect(glass[0].position[2]).toBe(site.frameZ)
      expect(of(before, 'spacer')).toHaveLength(0)
    }
  })

  it('leaves a door with a unit as it is: a door draws no glass', () => {
    for (const fill of ['door', 'doubleDoor'] as const) {
      const spec = OPENING_PRESETS[fill]
      expect(openingParts(spec, false, DEFAULT_SITE, undefined, TRIPLE)).toEqual(openingParts(spec, false))
    }
  })
})

describe('Double and Triple on a rectangle (SPEC v34 rules 3, 5)', () => {
  it('draws Double as two 4 mm panes 16 mm apart, centred on the frame, with one spacer ring between them', () => {
    const parts = openingParts(window, false, DEFAULT_SITE, undefined, DOUBLE)
    const [near, far] = of(parts, 'glass')
    expect(of(parts, 'glass')).toHaveLength(2)
    expect([near.size[2], far.size[2]]).toEqual([0.004, 0.004])
    expect((near.position[2] + far.position[2]) / 2).toBeCloseTo(DEFAULT_SITE.frameZ, 12)
    expect(far.position[2] - near.position[2]).toBeCloseTo(0.02, 12)
    expect(near.size.slice(0, 2)).toEqual(far.size.slice(0, 2))
    const spacers = of(parts, 'spacer')
    expect(spacers).toHaveLength(1)
    const [spacer] = spacers
    expect(spacer.ring).toBe(SPACER_WIDTH)
    expect(spacer.castShadow).toBe(false)
    expect(spacer.size[2]).toBeCloseTo(0.016, 12)
    expect(spacer.position[2]).toBeCloseTo(DEFAULT_SITE.frameZ, 12)
    // The ring runs round the inside of the frame: as wide and tall as the glass.
    expect(spacer.size.slice(0, 2)).toEqual(near.size.slice(0, 2))
    for (const pane of [near, far]) expect(pane.castShadow).toBe(false)
  })

  it('centres the unit on a recessed frame too', () => {
    const parts = openingParts(window, false, RECESSED, undefined, DOUBLE)
    const panes = of(parts, 'glass')
    expect((panes[0].position[2] + panes[1].position[2]) / 2).toBeCloseTo(RECESSED.frameZ, 12)
  })

  it('draws Triple as three panes and two spacers', () => {
    const parts = openingParts(window, false, DEFAULT_SITE, undefined, TRIPLE)
    expect(of(parts, 'glass').map((p) => p.position[2])).toEqual([expect.closeTo(-0.02, 12), expect.closeTo(0, 12), expect.closeTo(0.02, 12)])
    expect(of(parts, 'spacer')).toHaveLength(2)
  })

  it.each<GlassUnit>([{ kind: 'single' }, { kind: 'laminated' }, { kind: 'block' }, { kind: 'custom', mm: 30 }])('draws %o as one slab, no spacer', (unit) => {
    const parts = openingParts(window, false, DEFAULT_SITE, undefined, unit)
    expect(of(parts, 'glass')).toHaveLength(1)
    expect(of(parts, 'spacer')).toHaveLength(0)
  })
})

describe('the fit rule (SPEC v34 rule 4)', () => {
  it('draws Block 70 mm deep in a recessed 80 mm frame, and Triple its full 44 mm', () => {
    const [block] = of(openingParts(window, false, RECESSED, undefined, { kind: 'block' }), 'glass')
    expect(block.size[2]).toBeCloseTo(0.07, 12)
    const triple = of(openingParts(window, false, RECESSED, undefined, TRIPLE), 'glass')
    expect(triple[2].position[2] + 0.002 - (triple[0].position[2] - 0.002)).toBeCloseTo(0.044, 12)
  })

  it('never draws the unit deeper than the frame less 1 cm', () => {
    for (const unit of [{ kind: 'block' }, { kind: 'custom', mm: 100 }, TRIPLE] as GlassUnit[]) {
      const parts = openingParts(window, false, RECESSED, undefined, unit)
      const layers = [...of(parts, 'glass'), ...of(parts, 'spacer')]
      const front = Math.min(...layers.map((p) => p.position[2] - p.size[2] / 2))
      const back = Math.max(...layers.map((p) => p.position[2] + p.size[2] / 2))
      expect(back - front).toBeLessThanOrEqual(RECESSED.frameDepth - 0.01 + 1e-12)
    }
  })
})

describe('glazing bars (SPEC v34 rule 6)', () => {
  const barred = { ...window, panes: { across: 2, down: 2 } }
  it('keeps the 3 cm bars while the unit and 1 cm is no deeper: Thin and Single', () => {
    expect(bars(openingParts(barred, false)).map((b) => b.size[2])).toEqual([0.03, 0.03])
    expect(bars(openingParts(barred, false, DEFAULT_SITE, undefined, { kind: 'single' })).map((b) => b.size[2])).toEqual([0.03, 0.03])
  })

  it.each<[GlassUnit, number]>([
    [DOUBLE, 0.034],
    [TRIPLE, 0.054],
    [{ kind: 'block' }, 0.09],
  ])('deepens the bars to the unit and 1 cm: %o', (unit, depth) => {
    const parts = openingParts(barred, false, DEFAULT_SITE, undefined, unit)
    expect(bars(parts)).toHaveLength(2)
    for (const bar of bars(parts)) expect(bar.size[2]).toBeCloseTo(depth, 12)
  })

  it('deepens the bars of an arch and of a modern window too', () => {
    const arch = openingParts({ ...barred, shape: 'arch' }, false, DEFAULT_SITE, undefined, TRIPLE)
    const archBars = of(arch, 'frame').filter((p) => p.outline && p.size[2] < 0.1)
    expect(archBars.length).toBeGreaterThan(0)
    for (const bar of archBars) expect(bar.size[2]).toBeCloseTo(0.054, 12)
    const modern = openingParts({ ...barred, style: 'modern' }, false, DEFAULT_SITE, undefined, DOUBLE)
    for (const bar of bars(modern)) expect(bar.size[2]).toBeCloseTo(0.034, 12)
  })
})

describe('arched and round outlines (SPEC v34 rule 5)', () => {
  it.each<[string, OpeningSpec]>([
    ['an arch', { ...window, shape: 'arch' }],
    ['a round window', { ...window, shape: 'round' }],
  ])('%s gets layered panes on its outline and no spacer', (_name, spec) => {
    const thin = of(openingParts(spec, false), 'glass')[0]
    const parts = openingParts(spec, false, DEFAULT_SITE, undefined, TRIPLE)
    const panes = of(parts, 'glass')
    expect(panes).toHaveLength(3)
    for (const pane of panes) {
      expect(pane.outline).toEqual(thin.outline)
      expect(pane.size[2]).toBe(0.004)
    }
    expect(panes.map((p) => p.position[2])).toEqual([expect.closeTo(-0.02, 12), expect.closeTo(0, 12), expect.closeTo(0.02, 12)])
    expect(of(parts, 'spacer')).toHaveLength(0)
  })
})

// A corner window: two 4 m walls meeting at P, a window on each ending there (as corner.test.ts builds it).
const P: Vec2 = { x: 4, z: 0 }
const wall = (id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall => ({
  id,
  levelId: 'ground',
  a,
  b,
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  ...patch,
})
const cornerWindow = (id: string, wallId: string, offset: number, unit: GlassUnit | undefined, patch: Partial<Opening>): Opening => ({
  id,
  wallId,
  offset,
  flip: false,
  frame: { kind: 'painted', color: '#ffffff' },
  leaf: { kind: 'wood', color: '#b98a5e' },
  ...structuredClone(OPENING_PRESETS.windowSmall),
  width: 1.2,
  height: 1.2,
  sill: 1,
  ...(unit ? { unit } : {}),
  ...patch,
})
function corner(angle: number, unit: GlassUnit | undefined, patch: Partial<Opening> = {}): HouseDoc {
  const doc = emptyDoc()
  const turn = ((180 - angle) * Math.PI) / 180
  doc.walls.h = wall('h', { x: 0, z: 0 }, P)
  doc.walls.v = wall('v', P, { x: P.x + 4 * Math.cos(turn), z: P.z + 4 * Math.sin(turn) })
  doc.openings.x = cornerWindow('x', 'h', 4 - 0.6, unit, patch)
  doc.openings.y = cornerWindow('y', 'v', 0.6, unit, patch)
  return doc
}

/** Each of an opening's mitred layers (panes and the head's spacer runs) as the world points of its corner end, near face then far. */
function mitredEnds(doc: HouseDoc, id: string, material: 'glass' | 'spacer'): Vec2[][] {
  const opening = doc.openings[id]
  const w = doc.walls[opening.wallId]
  const [cut] = cornerCuts(doc).get(id)!
  const parts = openingParts(opening, false, openingSite(w, opening), [cut], opening.unit).filter((p) => p.material === material && p.slant)
  const t = tangentAt(w, opening.offset)
  const n = leftNormalAt(w, opening.offset)
  const centre = { x: w.a.x + t.x * opening.offset, z: w.a.z + t.z * opening.offset }
  // The spacers along the head only (one per gap), so each layer is one run.
  const layers = material === 'spacer' ? parts.filter((p) => p.position[1] > 0) : parts
  return layers.map((part) => {
    const slant = part.slant![cut.at === 1 ? 1 : 0]
    return [-1, 1].map((side) => {
      const z = (side * part.size[2]) / 2
      const x = part.position[0] + (cut.at * part.size[0]) / 2 + slant * z
      const across = part.position[2] + z
      return { x: centre.x + t.x * x - n.x * across, z: centre.z + t.z * x - n.z * across }
    })
  })
}

describe('a corner window with a unit (SPEC v34 rule 10)', () => {
  for (const angle of [90, 120]) {
    for (const [name, unit] of [['Double', DOUBLE], ['Triple', TRIPLE], ['Block', { kind: 'block' }]] as [string, GlassUnit][]) {
      it(`cuts each ${name} layer at the mitre at its own depth, so the twin's layers meet it at ${angle}°`, () => {
        const doc = corner(angle, unit)
        for (const material of ['glass', 'spacer'] as const) {
          const mine = mitredEnds(doc, 'x', material)
          const theirs = mitredEnds(doc, 'y', material)
          expect(mine).toHaveLength(theirs.length)
          // Every corner edge of every layer of one half is a corner edge of exactly one layer of the other.
          for (const layer of mine) {
            const meeting = theirs.filter((other) => layer.every((p) => other.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-6)))
            expect(meeting).toHaveLength(1)
          }
        }
      })
    }
  }

  it('draws a spacer along the head, along the bottom rail and up the far jamb in each gap', () => {
    const doc = corner(90, TRIPLE)
    const opening = doc.openings.x
    const parts = openingParts(opening, false, openingSite(doc.walls.h, opening), cornerCuts(doc).get('x'), TRIPLE)
    const spacers = of(parts, 'spacer')
    expect(spacers).toHaveLength(6)
    expect(spacers.filter((p) => p.slant)).toHaveLength(4)
    const jambs = spacers.filter((p) => !p.slant)
    expect(jambs).toHaveLength(2)
    // The far jamb's spacer stands at the end away from the corner, between the head and foot runs.
    for (const jamb of jambs) {
      expect(jamb.position[0]).toBeLessThan(0)
      expect(jamb.size[0]).toBe(SPACER_WIDTH)
      expect(jamb.size[1]).toBeCloseTo(opening.height - 0.1 - 2 * SPACER_WIDTH, 12)
    }
  })

  it('fits both halves to the shallower frame, so walls of different thickness draw the same layers (rule 4)', () => {
    // A 5 cm wall gives a 9 cm frame, a 30 cm wall a 34 cm one; Custom 100 mm fits only the deeper.
    const custom: GlassUnit = { kind: 'custom', mm: 100 }
    const doc = corner(90, custom)
    doc.walls.h.thickness = 0.05
    doc.walls.v.thickness = 0.3
    const cuts = cornerCuts(doc)
    expect(cuts.size).toBe(2)
    const layers = (id: string) => {
      const opening = doc.openings[id]
      const site = openingSite(doc.walls[opening.wallId], opening)
      return { site, glass: of(openingParts(opening, false, site, cuts.get(id), custom), 'glass') }
    }
    const [thin, thick] = [layers('x'), layers('y')]
    expect([thin.site.frameDepth, thick.site.frameDepth].map((d) => Math.round(d * 100))).toEqual([9, 34])
    expect(thin.glass).toHaveLength(1)
    expect(thick.glass).toHaveLength(1)
    // Both 8 cm: the 9 cm frame less its 1 cm, not 10 cm on the deeper half.
    expect(thin.glass[0].size[2]).toBeCloseTo(0.08, 12)
    expect(thick.glass[0].size[2]).toBeCloseTo(0.08, 12)
    expect(thick.glass[0].position[2] - thick.site.frameZ).toBeCloseTo(thin.glass[0].position[2] - thin.site.frameZ, 12)
    // And the two slabs meet face to face at the mitre.
    const mine = mitredEnds(doc, 'x', 'glass')
    const theirs = mitredEnds(doc, 'y', 'glass')
    for (const layer of mine) expect(theirs.filter((other) => layer.every((p) => other.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1e-6)))).toHaveLength(1)
  })

  it('fits a Double pair the same way: equal panes and gaps on both halves', () => {
    const doc = corner(90, DOUBLE)
    doc.walls.h.thickness = 0.02
    doc.walls.v.thickness = 0.3
    const cuts = cornerCuts(doc)
    const depths = (id: string) => {
      const opening = doc.openings[id]
      const parts = openingParts(opening, false, openingSite(doc.walls[opening.wallId], opening), cuts.get(id), DOUBLE)
      return parts.filter((p) => p.material !== 'frame').map((p) => [p.material, Math.round(p.size[2] * 1e6)])
    }
    // A 6 cm frame holds 5 cm: the Double's 24 mm fits it, so neither half shrinks, and they match.
    expect(depths('x')).toEqual(depths('y'))
  })

  it('draws a Thin corner window exactly as before', () => {
    const doc = corner(90, undefined)
    const opening = doc.openings.x
    const site = openingSite(doc.walls.h, opening)
    const cut = cornerCuts(doc).get('x')
    expect(openingParts(opening, false, site, cut, { kind: 'thin' })).toEqual(openingParts(opening, false, site, cut))
  })
})
