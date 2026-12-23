import { describe, expect, it } from 'vitest'
import { FURNITURE_HEIGHT_MAX, FURNITURE_SIZE_MAX, FURNITURE_SIZE_MIN, TREE_HEIGHT_MAX } from '../../core/constants'
import {
  FURNITURE_KIND_IDS,
  FURNITURE_KINDS,
  FURNITURE_ROOMS,
  defaultFurnitureFinish,
  furnitureHeightMax,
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
      // v19: a tree's height stops at its own maximum (SPEC v19 rule 8).
      expect(max).toBeLessThanOrEqual(size === 'height' ? furnitureHeightMax(kind) : FURNITURE_SIZE_MAX)
      expect(value).toBeGreaterThanOrEqual(min)
      expect(value).toBeLessThanOrEqual(max)
    }
    expect(info.base === undefined || (Number.isFinite(info.base) && info.base > 0)).toBe(true)
    expect(FURNITURE_ROOMS).toContain(info.room)
    expect(info.label.length).toBeGreaterThan(0)
  })

  it('has every kind of rule 5, the wall cabinet its own', () => {
    // v19: and the four plants of the Outdoor group; v21: and the five light fixtures of the Lighting group.
    // v52: and the hedge.
    expect(FURNITURE_KIND_IDS).toHaveLength(40)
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
    expect(tuck.sort()).toEqual(['bedside-table', 'coffee-table', 'desk-chair', 'dining-chair', 'table-lamp'])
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

describe('the plants (SPEC v19 rule 8)', () => {
  it('are the Outdoor group, after Bath', () => {
    // v21: Lighting comes after it.
    expect(FURNITURE_ROOMS.at(-2)).toBe('Outdoor')
    const outdoor = FURNITURE_KIND_IDS.filter((kind) => FURNITURE_KINDS[kind].room === 'Outdoor')
    expect(outdoor).toEqual(['shrub', 'small-tree', 'tree', 'planter', 'hedge'])
    for (const kind of outdoor) expect(FURNITURE_KINDS[kind].outdoor).toBe(true)
    expect(FURNITURE_KIND_IDS.filter((kind) => FURNITURE_KINDS[kind].outdoor)).toEqual(outdoor)
  })

  it('have the sizes the brief gives', () => {
    expect(FURNITURE_KINDS.shrub).toMatchObject({ width: 0.8, depth: 0.8, height: 0.9 })
    expect(FURNITURE_KINDS['small-tree']).toMatchObject({ width: 1.5, depth: 1.5, height: 3 })
    expect(FURNITURE_KINDS.tree).toMatchObject({ width: 4, depth: 4, height: 6 })
    expect(FURNITURE_KINDS.planter).toMatchObject({ width: 0.8, depth: 0.4, height: 0.5 })
    expect(FURNITURE_KINDS.hedge).toMatchObject({ width: 2, depth: 0.6, height: 1.2 })
  })

  it('lets trees grow to 8 m, and keeps every other kind at 3 m', () => {
    expect(TREE_HEIGHT_MAX).toBe(8)
    expect(furnitureHeightMax('tree')).toBe(8)
    expect(furnitureHeightMax('small-tree')).toBe(8)
    expect(sizeLimits('tree', 'height')).toEqual([FURNITURE_SIZE_MIN, 8])
    for (const kind of ['shrub', 'planter', 'sofa-3', 'hammock']) expect(furnitureHeightMax(kind)).toBe(FURNITURE_HEIGHT_MAX)
  })
})
