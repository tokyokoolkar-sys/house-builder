// v35 (SPEC v35 rules 4, 6): every glass part an opening draws carries its unit: where the pane stands in the unit, the
// unit's depth and glass, and a key that names the pane.
import { describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { GlassUnit, HouseDoc, Opening, OpeningSpec, Vec2, Wall } from '../../core/types'
import { ownedUnit } from '../../scene/gi/glass/unitData'
import { drawnUnit } from '../glass/glassUnit'
import { bentOpeningParts } from './bentOpening'
import { cornerCuts } from './corner'
import { DEFAULT_SITE, openingParts, openingSite, type OpeningPart, type OpeningSite } from './openingModel'

const glassOf = (parts: { material: string }[]) => parts.filter((part) => part.material === 'glass') as OpeningPart[]
const window: OpeningSpec = { ...OPENING_PRESETS.windowSmall, width: 1.2, height: 1.2 }
const RECESSED: OpeningSite = openingSite({}, { depth: 'left' })
const UNITS: (GlassUnit | undefined)[] = [undefined, { kind: 'thin' }, { kind: 'single' }, { kind: 'laminated' }, { kind: 'double' }, { kind: 'triple' }, { kind: 'block' }, { kind: 'custom', mm: 12 }]
const SHAPES: [string, OpeningSpec][] = [
  ['a rectangle', { ...window, panes: { across: 2, down: 2 } }],
  ['a modern rectangle', { ...window, style: 'modern' }],
  ['an arch', { ...window, shape: 'arch', panes: { across: 2, down: 2 } }],
  ['a round window', { ...window, shape: 'round', height: 1.2 }],
]

/** The unit's panes as unit data say: their z values, depths and the unit's depth add up as the drawn unit has them. */
function checkUnit(glass: OpeningPart[], unit: GlassUnit | undefined, site: OpeningSite, fitDepth = site.frameDepth) {
  const drawn = drawnUnit(unit, fitDepth)
  expect(glass).toHaveLength(drawn.panes.length)
  const keys = new Set<string>()
  glass.forEach((part, i) => {
    const data = part.unit!
    expect(data).toBeDefined()
    expect(data.unitKind).toBe(unit?.kind ?? 'thin')
    // Its depth along its local z: the part's size[2] is the pane's depth, and its z stands where the pane does.
    expect(part.size[2]).toBeCloseTo(drawn.panes[i].depth, 12)
    expect(data.z).toBeCloseTo(drawn.panes[i].z, 12)
    expect(part.position[2] - site.frameZ).toBeCloseTo(data.z, 12)
    expect(data.depth).toBeCloseTo(drawn.depth, 12)
    expect(data.glass).toBeCloseTo(drawn.panes.reduce((sum, p) => sum + p.depth, 0), 12)
    expect(data.bent).toBeUndefined()
    // One unit: one key; each pane its own paneKey.
    expect(data.key).toBe(glass[0].unit!.key)
    keys.add(data.paneKey)
  })
  expect(keys.size).toBe(glass.length)
  // The panes and the gaps between them fill the unit's depth: the outer faces stand at +-depth / 2.
  const faces = glass.flatMap((part) => [part.unit!.z - part.size[2] / 2, part.unit!.z + part.size[2] / 2])
  expect(Math.min(...faces)).toBeCloseTo(-drawn.depth / 2, 12)
  expect(Math.max(...faces)).toBeCloseTo(drawn.depth / 2, 12)
}

describe('unit data on glass parts (SPEC v35 rule 4)', () => {
  it.each(SHAPES)('%s: every pane of every unit, on a centred and a recessed frame', (_name, spec) => {
    for (const site of [DEFAULT_SITE, RECESSED]) {
      for (const unit of UNITS) checkUnit(glassOf(openingParts(spec, false, site, undefined, unit)), unit, site)
    }
  })

  it('no other part carries unit data, and a door draws no glass', () => {
    for (const [, spec] of SHAPES) {
      for (const part of openingParts(spec, false, DEFAULT_SITE, undefined, { kind: 'triple' })) {
        if (part.material !== 'glass') expect(part.unit).toBeUndefined()
      }
    }
    expect(glassOf(openingParts(OPENING_PRESETS.door, false))).toHaveLength(0)
  })

  it("a unit's key is its centre across the wall, and the pane key adds the pane's z", () => {
    const [near, far] = glassOf(openingParts(window, false, RECESSED, undefined, { kind: 'double' }))
    expect(near.unit!.key).toBe(`@${Math.round(RECESSED.frameZ * 1e4) / 1e4}`)
    expect(near.unit!.paneKey).toBe(`${near.unit!.key}#-0.01`)
    expect(far.unit!.paneKey).toBe(`${near.unit!.key}#0.01`)
    // The site puts its owner in front of both.
    expect(ownedUnit('w1', near.unit!)).toMatchObject({ key: `w1${near.unit!.key}`, paneKey: `w1${near.unit!.paneKey}` })
  })

  it('the same opening drawn again gives the same keys (float noise does not reach them)', () => {
    const keys = (site: OpeningSite) => glassOf(openingParts(window, false, site, undefined, { kind: 'triple' })).map((p) => p.unit!.paneKey)
    expect(keys({ ...DEFAULT_SITE, frameZ: 0.1 + 0.2 })).toEqual(keys({ ...DEFAULT_SITE, frameZ: 0.3 }))
  })

  it('bent glass carries its unit marked bent', () => {
    const curved: Wall = { id: 'c', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, bulge: 0.6, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }
    const glass = bentOpeningParts(curved, window, 2).filter((part) => part.material === 'glass')
    expect(glass.length).toBeGreaterThan(0)
    for (const part of glass) expect(part.unit).toMatchObject({ bent: true, unitKind: 'thin', z: 0 })
  })
})

// A corner window: two 4 m walls meeting at P, a window on each ending there (as glassUnitParts.test.ts builds it).
const P: Vec2 = { x: 4, z: 0 }
const wall = (id: string, a: Vec2, b: Vec2): Wall => ({
  id,
  levelId: 'ground',
  a,
  b,
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
})
const cornerWindow = (id: string, wallId: string, offset: number, unit: GlassUnit): Opening => ({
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
  unit,
})
function corner(unit: GlassUnit): HouseDoc {
  const doc = emptyDoc()
  doc.walls.h = wall('h', { x: 0, z: 0 }, P)
  doc.walls.v = wall('v', P, { x: P.x, z: 4 })
  doc.openings.x = cornerWindow('x', 'h', 4 - 0.6, unit)
  doc.openings.y = cornerWindow('y', 'v', 0.6, unit)
  return doc
}

describe("a corner window's unit data (SPEC v35 rule 4)", () => {
  it('each half is a unit of its own, its mitred panes along its local z', () => {
    const unit: GlassUnit = { kind: 'triple' }
    const doc = corner(unit)
    const cuts = cornerCuts(doc)
    const keys: string[] = []
    for (const id of ['x', 'y']) {
      const opening = doc.openings[id]
      const site = openingSite(doc.walls[opening.wallId], opening)
      const [cut] = cuts.get(id)!
      const glass = glassOf(openingParts(opening, false, site, [cut], unit))
      expect(glass.every((part) => part.slant !== undefined)).toBe(true)
      checkUnit(glass, unit, site, Math.min(site.frameDepth, cut.fitDepth ?? site.frameDepth))
      keys.push(...glass.map((part) => ownedUnit(id, part.unit!).paneKey))
    }
    expect(new Set(keys).size).toBe(6)
  })
})
