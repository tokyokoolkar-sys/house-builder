import { describe, expect, it } from 'vitest'
import { CELL_PARTS_MAX } from './constants'
import { defaultPattern, imageBytes, layerOnPiece, patternLimits, samePatterns, shiftPattern } from './facadePattern'
import { facadeLimits } from './openingShape'
import type { CellPart, Facade, FacadePattern, FacadeRule } from './types'

const box: CellPart = defaultPattern().cell.parts[0]
const rule = (over: Partial<FacadeRule> = {}): FacadeRule => ({ property: 'push', driver: { kind: 'constant', value: 0.5 }, min: 0, max: 0.05, ease: 'linear', ...over })
const layer = (pattern: FacadePattern): Facade => ({ kind: 'pattern', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: 'chalk' }, pattern })

describe('defaultPattern (SPEC v36 rule 3)', () => {
  it('is a plain brick, stretched, in half bond, with no rules', () => {
    const p = defaultPattern()
    expect(p.cell).toEqual({ w: 0.24, h: 0.075, d: 0.1, parts: [{ kind: 'box', x: 0, y: 0, z: 0.05, sx: 0.215, sy: 0.065, sz: 0.1, pitch: 0, yaw: 0, roll: 0, material: { kind: 'brick', color: '#b5603c' } }] })
    expect(p).toMatchObject({ fit: 'stretch', jointX: 0, jointY: 0, rowOffset: 0.5, colOffset: 0, rules: [] })
    expect(patternLimits(p)).toEqual(p)
  })
})

describe('patternLimits (SPEC v36 rule 3)', () => {
  it('pulls the cell, the layout and the offsets into their limits', () => {
    const p = patternLimits({
      ...defaultPattern(),
      cell: { w: 9, h: 0.001, d: 2, parts: [] },
      countX: 0,
      countY: 1000.4,
      jointX: -1,
      jointY: 0.9,
      rowOffset: 1.5,
      colOffset: -0.2,
      offsetX: 30,
      offsetY: -30,
    })
    expect(p.cell).toEqual({ w: 3, h: 0.02, d: 1, parts: [] })
    expect(p).toMatchObject({ countX: 1, countY: 400, jointX: 0, jointY: 0.5, rowOffset: 1, colOffset: 0, offsetX: 10, offsetY: -10 })
  })

  it('rounds counts to whole cells', () => {
    expect(patternLimits({ ...defaultPattern(), countX: 3.6, countY: 2.2 })).toMatchObject({ countX: 4, countY: 2 })
  })

  it('pulls each part’s sizes and place in, and its angles round to (-180, 180]', () => {
    const [part] = patternLimits({ ...defaultPattern(), cell: { ...defaultPattern().cell, parts: [{ ...box, x: 5, z: -5, sx: 0, sy: 4, sz: 0.01, yaw: 270, pitch: -190, roll: 180 }] } }).cell.parts
    expect(part).toMatchObject({ x: 3, z: -3, sx: 0.005, sy: 3, sz: 0.01, yaw: -90, pitch: 170, roll: 180 })
  })

  it('keeps an outline on a prism only and holes on a panel only, the holes’ open at most 0.8', () => {
    const outline = [{ x: 0, z: 0 }, { x: 0.1, z: 0 }, { x: 0, z: 0.1 }]
    const holes = { shape: 'round' as const, pitch: 0.05, open: 0.95 }
    const parts = patternLimits({
      ...defaultPattern(),
      cell: { ...defaultPattern().cell, parts: [{ ...box, kind: 'prism', outline }, { ...box, outline, holes }, { ...box, kind: 'panel', holes }] },
    }).cell.parts
    expect(parts[0].outline).toEqual(outline)
    expect(parts[1]).not.toHaveProperty('outline')
    expect(parts[1]).not.toHaveProperty('holes')
    expect(parts[2].holes).toEqual({ ...holes, open: 0.8 })
  })

  it('drops a prism of under 3 points, and parts past CELL_PARTS_MAX', () => {
    const many = Array.from({ length: CELL_PARTS_MAX + 3 }, () => box)
    const p = patternLimits({ ...defaultPattern(), cell: { ...defaultPattern().cell, parts: [{ ...box, kind: 'prism', outline: [{ x: 0, z: 0 }] }, ...many] } })
    expect(p.cell.parts).toHaveLength(CELL_PARTS_MAX)
    expect(p.cell.parts.every((part) => part.kind === 'box')).toBe(true)
  })

  it.each<[FacadeRule['property'], number, number]>([
    ['push', -1, 1],
    ['turn', -90, 90],
    ['tilt', -90, 90],
    ['size', 0.1, 3],
    ['shade', -1, 1],
    ['open', 0, 0.8],
  ])('holds a %s rule’s min and max within %s..%s', (property, min, max) => {
    expect(patternLimits({ ...defaultPattern(), rules: [rule({ property, min: -500, max: 500 })] }).rules[0]).toMatchObject({ min, max })
  })

  it('pulls each driver’s numbers in', () => {
    const rules = patternLimits({
      ...defaultPattern(),
      rules: [
        rule({ driver: { kind: 'constant', value: 2 } }),
        rule({ driver: { kind: 'wave', direction: 450, length: 0, phase: 1.25 } }),
        rule({ driver: { kind: 'point', x: 1, y: 2, radius: 0 } }),
        rule({ driver: { kind: 'curve', points: [{ x: 0, z: 0 }, { x: 1, z: 1 }], radius: 500 } }),
        rule({ driver: { kind: 'noise', scale: 0, seed: 3.7 } }),
        rule({ driver: { kind: 'openings', radius: 0.01 } }),
      ],
    }).rules.map((r) => r.driver)
    expect(rules).toEqual([
      { kind: 'constant', value: 1 },
      { kind: 'wave', direction: 90, length: 0.1, phase: 0.25 },
      { kind: 'point', x: 1, y: 2, radius: 0.05 },
      { kind: 'curve', points: [{ x: 0, z: 0 }, { x: 1, z: 1 }], radius: 100 },
      { kind: 'noise', scale: 0.05, seed: 4 },
      { kind: 'openings', radius: 0.05 },
    ])
  })

  it('drops a curve of under 2 points and an image that is not width × height bytes', () => {
    const rules = patternLimits({
      ...defaultPattern(),
      rules: [
        rule({ driver: { kind: 'curve', points: [{ x: 0, z: 0 }], radius: 1 } }),
        rule({ driver: { kind: 'image', data: btoa('abc'), width: 2, height: 2 } }),
        rule({ driver: { kind: 'image', data: btoa('abcd'), width: 2, height: 2 } }),
      ],
    }).rules
    expect(rules).toHaveLength(1)
    expect(rules[0].driver.kind).toBe('image')
  })

  it('puts a band’s corners in order', () => {
    expect(patternLimits({ ...defaultPattern(), band: { x0: 3, x1: 1, y0: 2, y1: 0.5 } }).band).toEqual({ x0: 1, x1: 3, y0: 0.5, y1: 2 })
  })
})

describe('imageBytes', () => {
  it('decodes width × height bytes, rows from the top', () => {
    expect([...imageBytes({ data: btoa(String.fromCharCode(0, 255, 7)), width: 3, height: 1 })!]).toEqual([0, 255, 7])
  })

  it('refuses a short image, a size past 64 a side, and text that is not base64', () => {
    expect(imageBytes({ data: btoa('ab'), width: 3, height: 1 })).toBeNull()
    expect(imageBytes({ data: btoa('a'.repeat(65)), width: 65, height: 1 })).toBeNull()
    expect(imageBytes({ data: '%%%', width: 1, height: 1 })).toBeNull()
    expect(imageBytes({ data: btoa('a'.repeat(64 * 64)), width: 64, height: 64 })).not.toBeNull()
  })
})

describe('facadeLimits and patterns', () => {
  it('gives a pattern layer without a pattern the default one, and takes a pattern off any other kind', () => {
    const plain: Facade = { kind: 'boards', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: 'chalk' } }
    expect(facadeLimits({ ...plain, kind: 'pattern' }).pattern).toEqual(defaultPattern())
    expect(facadeLimits({ ...plain, pattern: defaultPattern() })).toEqual(plain)
  })

  it('lets the gap reach 1 m (SPEC v36 rule 3)', () => {
    expect(facadeLimits({ ...layer(defaultPattern()), gap: 2 }).gap).toBe(1)
  })
})

describe('a pattern on a piece of its wall (SPEC v36 rule 5)', () => {
  const moving = (): FacadePattern => ({
    ...defaultPattern(),
    band: { x0: 1, x1: 5, y0: 0, y1: 2 },
    rules: [
      rule({ driver: { kind: 'point', x: 3, y: 1, radius: 1 } }),
      rule({ driver: { kind: 'curve', points: [{ x: 0.5, z: 0 }, { x: 4, z: 2 }], radius: 1 } }),
      rule({ driver: { kind: 'wave', direction: 0, length: 4, phase: 0 } }),
      rule({ driver: { kind: 'height' } }),
    ],
  })

  it('shifts the band, the points, the curves and a wave’s phase by the piece’s start', () => {
    const shifted = layerOnPiece(layer(moving()), 2, 6)!.pattern!
    expect(shifted.band).toEqual({ x0: -1, x1: 3, y0: 0, y1: 2 })
    expect(shifted.rules.map((r) => r.driver)).toEqual([
      { kind: 'point', x: 1, y: 1, radius: 1 },
      { kind: 'curve', points: [{ x: -1.5, z: 0 }, { x: 2, z: 2 }], radius: 1 },
      { kind: 'wave', direction: 0, length: 4, phase: 0.5 },
      { kind: 'height' },
    ])
  })

  it('leaves no layer on a piece its band lies wholly off', () => {
    expect(layerOnPiece(layer(moving()), 5, 8)).toBeUndefined()
    expect(layerOnPiece(layer(moving()), 0, 1)).toBeUndefined()
  })

  it('keeps a point or curve wholly off the piece: its numbers just lie outside the face', () => {
    const p = { ...moving(), band: undefined }
    expect(layerOnPiece(layer(p), 4.5, 9)!.pattern!.rules.map((r) => r.driver.kind)).toEqual(['point', 'curve', 'wave', 'height'])
  })

  it('leaves a layer of the old kinds as it is', () => {
    const boards: Facade = { kind: 'boards', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: 'chalk' } }
    expect(layerOnPiece(boards, 2, 3)).toBe(boards)
  })

  it('two pieces carry one pattern when the second is the first’s moved on by its length', () => {
    const p = moving()
    const first = { left: layer(p) }
    const second = { left: layer(shiftPattern(p, -2.3)) }
    expect(samePatterns(first, second, 2.3)).toBe(true)
    expect(samePatterns(first, second, 2)).toBe(false)
    expect(samePatterns(first, {}, 2.3)).toBe(false)
    expect(samePatterns(undefined, undefined, 1)).toBe(true)
  })
})
