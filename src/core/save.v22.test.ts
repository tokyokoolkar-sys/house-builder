// v36 (save v22): pattern facades and freestanding screens (SPEC v36 rules 4 and 14).
import { describe, expect, it } from 'vitest'
import { CELL_PART_KINDS, FACADE_DRIVER_KINDS, FACADE_EASES, FACADE_MATERIAL_KINDS, FACADE_RULE_PROPERTIES } from './constants'
import { emptyDoc } from './doc'
import { defaultPattern } from './facadePattern'
import { docText, parseDoc } from './save'
import { referenceHouses } from '../dev/referenceHouses'
import type { CellPart, Facade, FacadeDriver, FacadePattern, FacadeRule, HouseDoc, Railing } from './types'
import { docWith } from '../features/walls/testDocs'

type Raw = Record<string, unknown>
type Things = Record<string, Record<string, unknown>>

const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
const refused = (value: unknown): boolean => parseDoc(JSON.stringify(value)) instanceof Error
const things = (value: Raw, key: string): Things => value[key] as Things

/** 4 × 3 greyscale bytes, base64. */
const IMAGE = btoa(String.fromCharCode(0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 255))
const DRIVERS: Record<FacadeDriver['kind'], FacadeDriver> = {
  constant: { kind: 'constant', value: 0.25 },
  wave: { kind: 'wave', direction: 25, length: 6, phase: 0.1 },
  point: { kind: 'point', x: 2, y: 1.5, radius: 1.2 },
  curve: { kind: 'curve', points: [{ x: 0, z: 0.5 }, { x: 2, z: 2 }, { x: 4, z: 1 }], radius: 0.8 },
  noise: { kind: 'noise', scale: 0.6, seed: 42 },
  height: { kind: 'height' },
  openings: { kind: 'openings', radius: 0.7 },
  image: { kind: 'image', data: IMAGE, width: 4, height: 3 },
}
const RANGES: Record<FacadeRule['property'], [number, number]> = { push: [0, 0.05], turn: [-20, 30], tilt: [0, 15], size: [0.8, 1.2], omit: [0, 1], shade: [-0.3, 0.2], open: [0.1, 0.6] }

/** A part of every kind and every material: the kinds cycle while the materials run through. */
function everyPart(): CellPart[] {
  return FACADE_MATERIAL_KINDS.map((material, i) => {
    const kind = CELL_PART_KINDS[i % CELL_PART_KINDS.length]
    const part: CellPart = { kind, x: 0.01 * i, y: -0.02, z: 0.05, sx: 0.1, sy: 0.05, sz: 0.04, pitch: 5, yaw: -10, roll: 15, material: { kind: material, color: i % 2 ? '#a0522d' : 'terracotta' } }
    if (kind === 'prism') part.outline = [{ x: -0.05, z: 0 }, { x: 0.05, z: 0 }, { x: 0, z: 0.04 }]
    if (kind === 'panel') part.holes = { shape: i % 2 ? 'square' : 'round', pitch: 0.04, open: 0.35 }
    return part
  })
}

/** A rule of every property, ease and driver kind. */
function everyRule(): FacadeRule[] {
  return FACADE_DRIVER_KINDS.map((kind, i) => {
    const property = FACADE_RULE_PROPERTIES[i % FACADE_RULE_PROPERTIES.length]
    const [min, max] = RANGES[property]
    return { property, driver: DRIVERS[kind], min, max, ease: FACADE_EASES[i % FACADE_EASES.length] }
  })
}

const fullPattern = (): FacadePattern => ({
  cell: { w: 0.3, h: 0.2, d: 0.12, parts: everyPart() },
  fit: 'count',
  countX: 12,
  countY: 9,
  jointX: 0.01,
  jointY: 0.02,
  rowOffset: 0.5,
  colOffset: 0.25,
  offsetX: -0.1,
  offsetY: 0.2,
  atOpenings: 'cut',
  band: { x0: 0.5, x1: 3.5, y0: 0.3, y1: 2.6 },
  rules: everyRule(),
  preset: 'Wave',
})
const patternLayer = (pattern: FacadePattern = fullPattern()): Facade => ({ kind: 'pattern', gap: 0.3, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'metal', color: 'ink' }, pattern })
const boards: Facade = { kind: 'boards', gap: 0.05, depth: 0.04, size: 0.15, spacing: 0.2, finish: { kind: 'painted', color: 'chalk' } }
const screen = (over: Partial<Railing> = {}): Railing => ({ id: 'r', levelId: 'ground', nodes: [{ x: -3, z: 2 }, { x: 0, z: 2 }, { x: 0, z: 5 }], kind: 'screen', height: 4.5, finish: { kind: 'metal', color: 'ink' }, facade: patternLayer(), ...over })

/** A 4 m wall with a full pattern on its left face and boards on its right, and a screen railing. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  doc.walls.w.facade = { left: patternLayer(), right: boards }
  doc.railings.r = screen()
  return doc
}
/** The saved text of the house with the wall's left layer's pattern changed by `change`, as data. */
function savedWith(change: (pattern: Raw) => void): Raw {
  const value = raw(house())
  const facade = things(value, 'walls').w.facade as Things
  change(facade.left.pattern as Raw)
  return value
}
const readPattern = (value: Raw): FacadePattern | undefined => read(value).walls.w.facade?.left?.pattern

describe('pattern facades in the save (SPEC v36 rule 4, save v22)', () => {
  it('a new house is version 24 (v39: curved voids)', () => {
    expect(emptyDoc().version).toBe(34)
    expect(raw(house()).version).toBe(34)
  })

  it('round-trips every part kind, material, rule property, ease and driver kind, and a screen', () => {
    const doc = house()
    const back = read(raw(doc))
    expect(back).toEqual(doc)
    expect(raw(back)).toEqual(raw(doc))
    // v38: the same house as a version 22 save, its every pattern read as before.
    expect(raw(read({ ...raw(doc), version: 22 }))).toEqual(raw(doc))
  })

  it('is not read before version 22: the side is left with no layer, as an unknown kind is', () => {
    const value = { ...raw(house()), railings: {} }
    const back = read({ ...value, version: 21 })
    expect(back.walls.w.facade).toEqual({ right: boards })
  })

  it('refuses a screen railing before version 22, as an unknown kind', () => {
    expect(refused({ ...raw(house()), version: 21 })).toBe(true)
    expect(refused({ ...raw(house()), version: 22 })).toBe(false)
  })

  it('drops a part of an unknown kind or material, keeping the rest and the layer', () => {
    const pattern = readPattern(
      savedWith((p) => {
        const parts = (p.cell as Raw).parts as Raw[]
        parts[0].kind = 'sphere'
        ;(parts[1].material as Raw).kind = 'gold'
      }),
    )!
    expect(pattern.cell.parts).toEqual(everyPart().slice(2))
  })

  it('drops a prism with under 3 points', () => {
    const prism = everyPart().findIndex((part) => part.kind === 'prism')
    const pattern = readPattern(savedWith((p) => void ((((p.cell as Raw).parts as Raw[])[prism].outline as unknown[]).splice(1))))!
    expect(pattern.cell.parts.some((part) => part.kind === 'prism' && part.x === everyPart()[prism].x)).toBe(false)
  })

  it('keeps a part outside the cell', () => {
    const pattern = readPattern(savedWith((p) => void ((((p.cell as Raw).parts as Raw[])[0].x = 2))))!
    expect(pattern.cell.parts[0].x).toBe(2)
  })

  it('keeps a layer whose cell has no parts', () => {
    const pattern = readPattern(savedWith((p) => void ((p.cell as Raw).parts = [])))!
    expect(pattern.cell.parts).toEqual([])
  })

  it.each([
    ['property', (rule: Raw) => void (rule.property = 'glow')],
    ['ease', (rule: Raw) => void (rule.ease = 'bounce')],
    ['driver kind', (rule: Raw) => void ((rule.driver as Raw).kind = 'sun')],
  ])('drops a rule with an unknown %s', (_, spoil) => {
    const pattern = readPattern(savedWith((p) => spoil((p.rules as Raw[])[0])))!
    expect(pattern.rules).toEqual(everyRule().slice(1))
  })

  it('drops an image rule whose data is not width × height bytes, or larger than 64 × 64', () => {
    const image = FACADE_DRIVER_KINDS.indexOf('image')
    const spoilt = (change: (driver: Raw) => void) => readPattern(savedWith((p) => change((p.rules as Raw[])[image].driver as Raw)))!.rules
    expect(spoilt((d) => void (d.width = 5)).some((r) => r.driver.kind === 'image')).toBe(false)
    expect(spoilt((d) => void (d.data = btoa('x'.repeat(65 * 3)), (d.width = 65))).some((r) => r.driver.kind === 'image')).toBe(false)
    expect(spoilt((d) => void (d.data = 'not base64!')).some((r) => r.driver.kind === 'image')).toBe(false)
    expect(spoilt(() => {})).toHaveLength(everyRule().length)
  })

  it('drops a curve of under 2 points', () => {
    const curve = FACADE_DRIVER_KINDS.indexOf('curve')
    const pattern = readPattern(savedWith((p) => void ((((p.rules as Raw[])[curve].driver as Raw).points as unknown[]).splice(1))))!
    expect(pattern.rules.some((r) => r.driver.kind === 'curve')).toBe(false)
  })

  it('pulls its numbers into their limits', () => {
    const pattern = readPattern(
      savedWith((p) => {
        p.countX = 1000
        p.jointY = 3
        ;(p.cell as Raw).w = 50
        ;((p.rules as Raw[])[0] as Raw).max = 9
      }),
    )!
    expect(pattern).toMatchObject({ countX: 400, jointY: 0.5 })
    expect(pattern.cell.w).toBe(3)
    expect(pattern.rules[0].max).toBe(1)
  })

  it('refuses a number that is not one, and a fit or "at openings" not in the lists', () => {
    expect(refused(savedWith((p) => void (p.countX = '4')))).toBe(true)
    expect(refused(savedWith((p) => void (p.fit = 'tile')))).toBe(true)
    expect(refused(savedWith((p) => void (p.atOpenings = 'around')))).toBe(true)
    expect(refused(savedWith((p) => void (((p.cell as Raw).parts as Raw[])[0].sx = null)))).toBe(true)
  })

  it('writes no band when the pattern has none', () => {
    const doc = house()
    doc.walls.w.facade!.left = patternLayer(defaultPattern())
    const pattern = ((things(raw(doc), 'walls').w.facade as Things).left as Raw).pattern as Raw
    expect(pattern).not.toHaveProperty('band')
    expect(read(raw(doc))).toEqual(doc)
  })
})

describe('the freestanding screen in the save (SPEC v36 rule 14)', () => {
  it('may stand as high as SCREEN_MAX, no higher', () => {
    const value = raw(house())
    things(value, 'railings').r.height = 9
    expect(read(value).railings.r.height).toBe(6)
  })

  it('keeps a screen with no layer', () => {
    const doc = house()
    delete doc.railings.r.facade
    expect(read(raw(doc)).railings.r).toEqual(doc.railings.r)
  })

  it('reads no railing layer before version 22', () => {
    const doc = house()
    doc.railings.r = { ...screen(), kind: 'bars', height: 1 }
    expect(read({ ...raw(doc), version: 21, walls: {} }).railings.r).not.toHaveProperty('facade')
  })
})

describe('the reference houses and the old saves', () => {
  const houses = referenceHouses()

  it.each(Object.keys(houses))('%s is version 24', (name) => {
    expect(raw(houses[name]).version).toBe(34)
  })

  // Neither a version 19 save (no glazing, no going), a version 20 one (no unit), a version 21 one (no pattern, no
  // screen) nor a version 22 one (no wrap) carries a field these houses use, so each reference house reads back as the
  // same house (now version 24).
  it.each(Object.keys(houses).flatMap((name) => [19, 20, 21, 22].map((version) => [name, version] as const)))(
    '%s as a version %i save reads back as the same house',
    (name, version) => {
      const current = raw(houses[name])
      expect(JSON.parse(docText(read({ ...current, version })))).toEqual(current)
    },
  )
})
