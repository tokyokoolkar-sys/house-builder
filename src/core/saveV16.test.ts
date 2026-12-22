// v21 (save v16): glass in openings and railings, and the site (SPEC v21 rule 3).
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS, DEFAULT_SITE, OPENING_PRESETS, PANES_ACROSS_MAX, PANES_DOWN_MAX } from './constants'
import { DEFAULT_FINISH } from './finishes'
import { docText, parseDoc } from './save'
import type { Glass, HouseDoc, Railing } from './types'
import { referenceHouses } from '../dev/referenceHouses'
import { addOpening, docWith } from '../features/walls/testDocs'

const glass: Glass = { pattern: 'ribs', size: 0.08, tint: 'bronze', roughness: 0.4 }

const railing = (fields: Partial<Railing> = {}): Railing => ({
  id: 'r1',
  levelId: 'ground',
  nodes: [
    { x: 0, z: 0 },
    { x: 3, z: 0 },
  ],
  kind: 'glass',
  height: 1,
  finish: DEFAULT_FINISH.steel(),
  ...fields,
})

/** A house with a glass wall, a glass railing and a site that is not the placeholder. */
function glassHouse(): HouseDoc {
  const doc = addOpening(docWith({ w1: [0, 0, 6, 0] }), 'o1', 'w1', 3, 'glassWall')
  doc.openings.o1.glass = { ...glass }
  doc.railings.r1 = railing({ glass: { ...glass } })
  doc.site = { latitude: 52, north: 30 }
  return doc
}

/** A file as JSON, with the fields these tests change typed; the rest is as the save wrote it. */
interface Raw {
  version: number
  site?: Record<string, number>
  openings: Record<string, { glass?: Record<string, unknown>; panes?: Record<string, number>; [key: string]: unknown }>
  railings: Record<string, { glass?: Record<string, unknown>; [key: string]: unknown }>
  [key: string]: unknown
}

/** The file a house would be saved as, parsed back as JSON so it can be changed field by field. */
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw

const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

describe('a version 15 file (SPEC v21 rule 3)', () => {
  it('loads on the placeholder site, with no glass anywhere', () => {
    const old = { ...raw(glassHouse()), version: 15 }
    delete old.site
    const doc = read(old)
    expect(doc.site).toEqual(DEFAULT_SITE)
    expect(doc.openings.o1.glass).toBeUndefined()
    expect(doc.railings.r1.glass).toBeUndefined()
  })

  it('ignores glass and a site it may have, as it did not have them', () => {
    const doc = read({ ...raw(glassHouse()), version: 15, site: { latitude: 52, north: 30 } })
    expect(doc.site).toEqual(DEFAULT_SITE)
    expect(doc.openings.o1).not.toHaveProperty('glass')
    expect(doc.railings.r1).not.toHaveProperty('glass')
  })

  it('keeps its geometry: the same opening and railing as a version 15 read gives', () => {
    const old = { ...raw(glassHouse()), version: 15 }
    delete old.site
    delete old.openings.o1.glass
    delete old.railings.r1.glass
    const doc = read(old)
    const opening = { ...doc.openings.o1 }
    delete opening.glass
    const preset = OPENING_PRESETS.glassWall
    expect(opening).toMatchObject({ width: preset.width, height: preset.height, sill: preset.sill, fill: 'glass', panes: preset.panes })
    expect(doc.railings.r1).toMatchObject({ kind: 'glass', height: 1, nodes: railing().nodes })
  })
})

describe('a version 16 file', () => {
  it('keeps the glass on an opening and a railing, and a site that is not the default', () => {
    const back = read(raw(glassHouse()))
    expect(back.version).toBe(32)
    expect(back.openings.o1.glass).toEqual(glass)
    expect(back.railings.r1.glass).toEqual(glass)
    expect(back.site).toEqual({ latitude: 52, north: 30 })
  })

  it('writes the default glass and the default site absent', () => {
    const house = glassHouse()
    house.openings.o1.glass = { ...DEFAULT_GLASS }
    house.railings.r1 = railing({ glass: { ...DEFAULT_GLASS } })
    house.site = { ...DEFAULT_SITE }
    const file = raw(house)
    expect(file).not.toHaveProperty('site')
    expect(file.openings.o1).not.toHaveProperty('glass')
    expect(file.railings.r1).not.toHaveProperty('glass')
    const back = read(file)
    expect(back.site).toEqual(DEFAULT_SITE)
    expect(back.openings.o1.glass).toBeUndefined()
  })

  it('pulls a size of 1 to 0.4, and a roughness of -1 to 0', () => {
    const file = raw(glassHouse())
    file.openings.o1.glass = { pattern: 'blocks', size: 1, tint: 'grey', roughness: -1 }
    expect(read(file).openings.o1.glass).toEqual({ pattern: 'blocks', size: 0.4, tint: 'grey', roughness: 0 })
  })

  it('holds the latitude to ±66, and turns north into [0, 360)', () => {
    const file = raw(glassHouse())
    file.site = { latitude: 80, north: -90 }
    expect(read(file).site).toEqual({ latitude: 66, north: 270 })
    file.site = { latitude: -90, north: 360 }
    expect(read(file).site).toEqual({ latitude: -66, north: 0 })
  })

  it('refuses an unknown pattern or tint, naming the field', () => {
    const pattern = raw(glassHouse())
    pattern.openings.o1.glass = { ...glass, pattern: 'swirl' }
    const bad = parseDoc(JSON.stringify(pattern))
    expect(bad).toBeInstanceOf(Error)
    expect((bad as Error).message).toMatch(/openings\.o1\.glass\.pattern/)

    const tint = raw(glassHouse())
    tint.railings.r1.glass = { ...glass, tint: 'pink' }
    expect((parseDoc(JSON.stringify(tint)) as Error).message).toMatch(/railings\.r1\.glass\.tint/)
  })

  it('loads panes up to 12 across and 6 down, and refuses one more', () => {
    expect(PANES_ACROSS_MAX).toBe(12)
    expect(PANES_DOWN_MAX).toBe(6)
    const grid = raw(glassHouse())
    grid.openings.o1.panes = { across: 12, down: 6 }
    expect(read(grid).openings.o1.panes).toEqual({ across: 12, down: 6 })

    const across = raw(glassHouse())
    across.openings.o1.panes = { across: 13, down: 1 }
    expect((parseDoc(JSON.stringify(across)) as Error).message).toMatch(/panes\.across/)

    const down = raw(glassHouse())
    down.openings.o1.panes = { across: 1, down: 7 }
    expect((parseDoc(JSON.stringify(down)) as Error).message).toMatch(/panes\.down/)
  })

  it('reads a house with no site as the placeholder site', () => {
    const file = raw(glassHouse())
    delete file.site
    expect(read(file).site).toEqual(DEFAULT_SITE)
  })
})

describe('the reference houses', () => {
  it.each(Object.entries(referenceHouses()))('%s survives a save and a load unchanged', (_name, doc) => {
    expect(read(raw(doc))).toEqual(doc)
  })
})
