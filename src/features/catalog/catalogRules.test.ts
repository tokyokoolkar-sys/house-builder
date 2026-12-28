import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { CatalogTexture, Finish } from '../../core/types'
import { addWall, at, house } from '../voids/testDocs'
import {
  CATALOG_CAP,
  drawnTextureIds,
  isCatalogId,
  MAP_PIXELS,
  mapSize,
  meanHex,
  ROUGH_PIXELS,
  mayPick,
  sameFinish,
  textureIds,
  textureRepeat,
  TEXTURE_SCALE_MAX,
  TEXTURE_SCALE_MIN,
} from './catalogRules'

const tex = (id: string, scale = 1, turn: CatalogTexture['turn'] = 0): CatalogTexture => ({ id, scale, turn })

describe('catalog ids (SPEC v40 rule 2)', () => {
  it('takes Poly Haven slugs and colour versions', () => {
    for (const id of ['red_brick', 'brick_wall_001', 'aerial_asphalt_01', 'leather_red_02:coll1', 'fabric_pattern_05:col_01', 'snow_02'])
      expect(isCatalogId(id)).toBe(true)
  })
  it('refuses anything that could reach outside the list', () => {
    for (const id of ['', 'Red_Brick', '../x', 'a/b', 'red brick', 'red-brick', '_red', 'red_', 'red__brick', 'a:b:c', 'a:', ':a', 'x'.repeat(81), 'https://evil', 'a?b', 7, null, undefined, {}])
      expect(isCatalogId(id)).toBe(false)
  })
  it('allows 80 characters and no more', () => {
    expect(isCatalogId('a'.repeat(80))).toBe(true)
    expect(isCatalogId('a'.repeat(81))).toBe(false)
  })
  it('has the scale bounds of rule 3', () => {
    expect([TEXTURE_SCALE_MIN, TEXTURE_SCALE_MAX]).toEqual([0.1, 10])
  })
})

describe('the ids a house uses and the cap (rule 4)', () => {
  it('finds a texture on any finish, at any depth, once each, in id order', () => {
    const doc = house()
    addWall(doc, 'w2', doc.levels[0].id, at(0, 5), at(4, 5))
    const [w1, w2] = Object.values(doc.walls)
    w1.finish.left = { ...w1.finish.left, texture: tex('red_brick') }
    w1.finish.right = { ...w1.finish.right, texture: tex('plywood', 2, 1) }
    w2.finish.left = { ...w2.finish.left, texture: tex('red_brick', 0.5) }
    doc.levels[0].slabEdge = { kind: 'plaster', color: 'chalk', texture: tex('aerial_beach_01') }
    expect(textureIds(doc)).toEqual(['aerial_beach_01', 'plywood', 'red_brick'])
  })
  it('counts no second colour that a Plain stair, railing or opening only carries (SPEC v55 rule 15)', () => {
    const doc = house()
    const levelId = doc.levels[0].id
    const steel = DEFAULT_FINISH.steel()
    const wood = (id: string) => ({ kind: 'wood', color: '#b98a5e', texture: tex(id) }) as const
    doc.stairs.s = { id: 's', levelId, at: at(0, 0), dir: 0, width: 1, finish: wood('oak_veneer_01'), frame: wood('red_brick'), picked: { frame: true } }
    doc.railings.r = { id: 'r', levelId, nodes: [at(5, 5), at(7, 5)], kind: 'bars', height: 1, finish: steel, rail: wood('plywood'), picked: { wood: true } }
    doc.voids.v = { id: 'v', levelId, nodes: [at(1, 1), at(2, 1), at(2, 2)], railing: true, railingFinish: steel, railingRail: wood('bark_willow'), railingPicked: { wood: true } }
    expect(textureIds(doc)).toEqual(['oak_veneer_01'])
    for (const part of [doc.stairs.s, doc.railings.r]) part.style = 'classic'
    doc.voids.v.railingStyle = 'classic'
    expect(textureIds(doc)).toEqual(['bark_willow', 'oak_veneer_01', 'plywood', 'red_brick'])
  })
  it('a house with none has none', () => {
    expect(textureIds(house())).toEqual([])
  })
  it('draws the first 16 ids in id order', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `t_${String(i).padStart(2, '0')}`).reverse()
    const drawn = drawnTextureIds(ids)
    expect(drawn.size).toBe(CATALOG_CAP)
    expect(drawn.has('t_00')).toBe(true)
    expect(drawn.has('t_15')).toBe(true)
    expect(drawn.has('t_16')).toBe(false)
  })
  it('lets a 17th id be picked only when it is already used', () => {
    const doc = house()
    const walls = Object.values(doc.walls)
    for (let i = 0; i < CATALOG_CAP; i++) {
      const wall = walls[i % walls.length]
      if (i < walls.length) wall.finish.left = { ...wall.finish.left, texture: tex(`t_${i}`) }
      else {
        addWall(doc, `extra${i}`, doc.levels[0].id, at(i, 9), at(i + 1, 9))
        doc.walls[`extra${i}`].finish.left = { ...doc.walls[`extra${i}`].finish.left, texture: tex(`t_${i}`) }
      }
    }
    expect(textureIds(doc)).toHaveLength(CATALOG_CAP)
    const picked = (into: string, id: string) => {
      const after = structuredClone(doc)
      after.walls[into].finish.right = { ...after.walls[into].finish.right, texture: tex(id) }
      return after
    }
    const someWall = walls[0].id
    expect(mayPick(doc, picked(someWall, 't_3'), 't_3')).toBe(true)
    expect(mayPick(doc, picked(someWall, 'new_one'), 'new_one')).toBe(false)
    // In place of the only use of another id: the house stays at the cap.
    const swapped = structuredClone(doc)
    swapped.walls[someWall].finish.left = { ...swapped.walls[someWall].finish.left, texture: tex('new_one') }
    expect(mayPick(doc, swapped, 'new_one')).toBe(true)
  })
  it('lets any id be picked under the cap', () => {
    const doc = house()
    const after = structuredClone(doc)
    const first = Object.values(after.walls)[0]
    first.finish.left = { ...first.finish.left, texture: tex('red_brick') }
    expect(mayPick(doc, after, 'red_brick')).toBe(true)
  })
})

describe('real size (rule 5)', () => {
  it('one copy covers size × scale metres of a UV unit', () => {
    expect(textureRepeat([2, 1], 1, 1)).toEqual([0.5, 1])
    expect(textureRepeat([2, 1], 2, 1)).toEqual([0.25, 0.5])
    expect(textureRepeat([1.5, 1.5], 1, 0.5)).toEqual([1 / 3, 1 / 3])
  })
})

describe('the mean as a colour (rule 3)', () => {
  it('writes the linear mean as sRGB #rrggbb', () => {
    expect(meanHex([0, 0, 0])).toBe('#000000')
    expect(meanHex([1, 1, 1])).toBe('#ffffff')
    expect(meanHex([0.21586, 0.21586, 0.21586])).toBe('#808080')
    expect(meanHex([0.27701, 0.13778, 0.08509])).toMatch(/^#[0-9a-f]{6}$/)
  })
  it('clamps what is out of range', () => {
    expect(meanHex([-1, 2, Number.NaN])).toBe('#00ff00')
  })
})

describe('comparing finishes (rule 2)', () => {
  const plain: Finish<string> = { kind: 'plaster', color: 'chalk' }
  it('a texture makes two finishes differ', () => {
    expect(sameFinish(plain, { ...plain })).toBe(true)
    expect(sameFinish(plain, { ...plain, texture: tex('red_brick') })).toBe(false)
    expect(sameFinish({ ...plain, texture: tex('red_brick') }, { ...plain, texture: tex('red_brick') })).toBe(true)
    expect(sameFinish({ ...plain, texture: tex('red_brick') }, { ...plain, texture: tex('red_brick', 2) })).toBe(false)
    expect(sameFinish({ ...plain, texture: tex('red_brick') }, { ...plain, texture: tex('red_brick', 1, 1) })).toBe(false)
    expect(sameFinish({ ...plain, texture: tex('red_brick') }, { ...plain, texture: tex('plywood') })).toBe(false)
  })
  it('kind and colour still count', () => {
    expect(sameFinish(plain, { ...plain, kind: 'brick' })).toBe(false)
    expect(sameFinish(plain, { ...plain, color: 'ink' })).toBe(false)
  })
})

describe('decoded map sizes (SPEC v40 rule 6)', () => {
  it('keeps a map within its pixel budget as it is', () => {
    expect(mapSize(1024, 1024, MAP_PIXELS)).toEqual([1024, 1024])
    expect(mapSize(1024, 512, MAP_PIXELS)).toEqual([1024, 512])
    expect(mapSize(512, 512, ROUGH_PIXELS)).toEqual([512, 512])
  })
  it('shrinks a bigger one to the budget, keeping its shape', () => {
    const [w, h] = mapSize(1024, 2048, MAP_PIXELS)
    expect(w * h).toBeLessThanOrEqual(MAP_PIXELS)
    expect(h / w).toBeCloseTo(2, 2)
    expect(mapSize(1024, 1024, ROUGH_PIXELS)).toEqual([512, 512])
    const [rw, rh] = mapSize(1024, 2048, ROUGH_PIXELS)
    expect(rw * rh).toBeLessThanOrEqual(ROUGH_PIXELS)
    expect(rh / rw).toBeCloseTo(2, 1)
  })
  it('never goes below one pixel a side', () => {
    expect(mapSize(1, 100000, 16)).toEqual([1, 16])
  })
  it('puts 16 sets with mipmaps under 256 MiB whatever their shape', () => {
    const bytes = (w: number, h: number) => w * h * 4 * (4 / 3)
    for (const [w, h] of [[1024, 1024], [1024, 2048], [2048, 1024], [1024, 512]] as const) {
      const set = 2 * bytes(...mapSize(w, h, MAP_PIXELS)) + bytes(...mapSize(w, h, ROUGH_PIXELS))
      expect(16 * set).toBeLessThan(256 * 2 ** 20)
    }
  })
})
