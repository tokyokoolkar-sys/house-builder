import { describe, expect, it } from 'vitest'
import { FURNITURE_HEIGHT_MAX, FURNITURE_SIZE_MAX, FURNITURE_SIZE_MIN } from '../../core/constants'
import {
  FURNITURE_KIND_IDS,
  FURNITURE_KINDS,
  FURNITURE_ROOMS,
  defaultFurnitureFinish,
  kindInfo,
  newFurniture,
  normalDeg,
  sizeEditable,
  sizeLimits,
  type FurnitureSize,
} from './furnitureKinds'

const SIZES: FurnitureSize[] = ['width', 'depth', 'height']

describe('the kind table (SPEC v18 rules 4 and 5)', () => {
  it.each(FURNITURE_KIND_IDS)('%s has finite positive defaults inside its limits', (kind) => {
    const info = FURNITURE_KINDS[kind]
    for (const size of SIZES) {
      const value = info[size]
      expect(Number.isFinite(value) && value > 0).toBe(true)
      const [min, max] = sizeLimits(kind, size)
      expect(min).toBeGreaterThanOrEqual(FURNITURE_SIZE_MIN)
      expect(max).toBeLessThanOrEqual(size === 'height' ? FURNITURE_HEIGHT_MAX : FURNITURE_SIZE_MAX)
      expect(value).toBeGreaterThanOrEqual(min)
      expect(value).toBeLessThanOrEqual(max)
    }
    expect(info.base === undefined || (Number.isFinite(info.base) && info.base > 0)).toBe(true)
    expect(FURNITURE_ROOMS).toContain(info.room)
    expect(info.label.length).toBeGreaterThan(0)
  })

  it('has every kind of rule 5, the wall cabinet its own', () => {
    expect(FURNITURE_KIND_IDS).toHaveLength(30)
    expect(FURNITURE_KINDS['wall-cabinet']).toMatchObject({ room: 'Kitchen', depth: 0.35, height: 0.75, base: 1.45, limits: { width: [0.3, 6] } })
  })

  it('stores the sizes the SPEC gives', () => {
    expect(FURNITURE_KINDS['bed-queen']).toMatchObject({ width: 1.6, depth: 2, height: 1 })
    expect(FURNITURE_KINDS['dining-table-round']).toMatchObject({ width: 1, depth: 1, height: 0.75 })
    expect(FURNITURE_KINDS.shower).toMatchObject({ width: 0.9, depth: 0.9, height: 2, fixed: true })
    expect(FURNITURE_KINDS['kitchen-run'].limits?.width).toEqual([0.6, 6])
    expect(FURNITURE_KINDS.wardrobe.limits?.width).toEqual([0.5, 3])
  })

  it('marks the tuck and handed kinds', () => {
    const tuck = FURNITURE_KIND_IDS.filter((kind) => FURNITURE_KINDS[kind].tuck)
    const handed = FURNITURE_KIND_IDS.filter((kind) => FURNITURE_KINDS[kind].handed)
    expect(tuck.sort()).toEqual(['bedside-table', 'coffee-table', 'desk-chair', 'dining-chair'])
    expect(handed.sort()).toEqual(['kitchen-run', 'sofa-l'])
  })

  it('fixes the sanitaryware; the basin keeps only its vanity width', () => {
    for (const kind of ['wc', 'bath', 'shower'] as const) for (const size of SIZES) expect(sizeEditable(kind, size)).toBe(false)
    expect(sizeEditable('basin', 'width')).toBe(true)
    expect(sizeLimits('basin', 'width')).toEqual([0.6, 1.2])
    expect(sizeEditable('basin', 'depth')).toBe(false)
    expect(sizeEditable('basin', 'height')).toBe(false)
    expect(sizeEditable('sofa-3', 'height')).toBe(true)
  })

  it('gives an unknown kind a plain box', () => {
    const info = kindInfo('hammock')
    expect(info).toMatchObject({ width: 1, depth: 1, height: 1 })
    expect(info.fixed).toBeUndefined()
    expect(sizeLimits('hammock', 'height')).toEqual([FURNITURE_SIZE_MIN, FURNITURE_HEIGHT_MAX])
    expect(defaultFurnitureFinish('hammock').kind).toBe('wood')
  })

  it('paints the bathroom white by default, and makes the bedroom wood', () => {
    expect(defaultFurnitureFinish('wc')).toEqual({ kind: 'painted', color: 'chalk' })
    expect(defaultFurnitureFinish('bed-double').kind).toBe('wood')
  })

  it('gives the same object on every read', () => {
    expect(defaultFurnitureFinish('wc')).toBe(defaultFurnitureFinish('basin'))
    expect(defaultFurnitureFinish('bed-double')).toBe(defaultFurnitureFinish('sofa-3'))
    expect(Object.isFrozen(defaultFurnitureFinish('wc'))).toBe(true)
    expect(Object.isFrozen(defaultFurnitureFinish('desk'))).toBe(true)
  })
})

describe('newFurniture', () => {
  it('makes a piece of its kind at its catalogue size, centred on the point', () => {
    const piece = newFurniture('desk', { x: 1, z: -2 }, 'ground')
    expect(piece).toEqual({ id: piece.id, levelId: 'ground', kind: 'desk', at: { x: 1, z: -2 }, rotationDeg: 0, width: 1.2, depth: 0.6, height: 0.75 })
    expect(newFurniture('desk', { x: 1, z: -2 }, 'ground').id).not.toBe(piece.id)
  })

  it('gives a wall cabinet its base, and normalises a turn', () => {
    const piece = newFurniture('wall-cabinet', { x: 0, z: 0 }, 'l1', -90)
    expect(piece.base).toBe(1.45)
    expect(piece.rotationDeg).toBe(270)
  })
})

describe('normalDeg', () => {
  it.each([
    [0, 0],
    [360, 0],
    [-0, 0],
    [725, 5],
    [-15, 345],
    [-360, 0],
  ])('%s is %s', (input, want) => {
    expect(Object.is(normalDeg(input), want)).toBe(true)
  })
})
