// v47 (SPEC v47 rules 1, 4, 5, 13, 14): the Hex tiling switch on a part, on the brush and on the street; pressing what a
// surface already draws does nothing; another texture clears it; Scale and Turn keep it.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { setPartTexture, setPartTextureHex, setPartTextureScale, turnPartTexture, wallSidePart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { CatalogTexture, Wall } from '../../core/types'
import { loadCatalog } from '../catalog/catalogList'
import { sameTexture } from '../catalog/catalogRules'
import { painted } from '../paint/brush'
import { loadBrushTexture, setBrushTextureHex, useBrush } from '../paint/brushStore'
import { putStreet, setStreetHex } from '../site/streetEdit'

const MEAN: [number, number, number] = [0.2, 0.2, 0.2]
const wall = (texture?: CatalogTexture): Wall => ({
  id: 'w',
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: '#a0a0a0', ...(texture ? { texture } : {}) }, right: { kind: 'plaster', color: 'chalk' } },
})

const house = () => useHouse.getState()
const labels = () => house().past.map((entry) => entry.label)
const texture = () => house().doc.walls.w.finish.left.texture
const part = () => wallSidePart('w', 'left')

beforeAll(async () => {
  await loadCatalog()
})

beforeEach(() => {
  const doc = emptyDoc()
  doc.walls.w = wall({ id: 'cracked_concrete', scale: 1, turn: 0 })
  useHouse.getState().load(doc)
  useBrush.setState({ texture: undefined })
})

describe("a part's switch (SPEC v47 rule 13)", () => {
  it('pressing what it draws (its default) does nothing', () => {
    expect(setPartTextureHex(part(), true)).toBe(false)
    expect(labels()).toEqual([])
  })

  it('off is one step that stores it; on again stores on; undo takes each back', () => {
    expect(setPartTextureHex(part(), false)).toBe(true)
    expect(texture()).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0, hex: false })
    expect(setPartTextureHex(part(), true)).toBe(true)
    expect(texture()?.hex).toBe(true)
    expect(labels()).toEqual(['Wall hex tiling off', 'Wall hex tiling on'])
    house().undo()
    expect(texture()?.hex).toBe(false)
    house().undo()
    expect(texture()).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0 })
  })

  it('turns on a texture that starts off', () => {
    house().load({ ...house().doc, walls: { w: wall({ id: 'red_brick', scale: 1, turn: 0 }) } })
    expect(setPartTextureHex(part(), false)).toBe(false)
    expect(setPartTextureHex(part(), true)).toBe(true)
    expect(texture()?.hex).toBe(true)
  })

  it('nothing on a part with no texture', () => {
    house().load({ ...house().doc, walls: { w: wall() } })
    expect(setPartTextureHex(part(), false)).toBe(false)
    expect(labels()).toEqual([])
  })

  it('Scale and Turn keep it; another texture clears it (rule 1)', () => {
    setPartTextureHex(part(), false)
    setPartTextureScale(part(), 2)
    turnPartTexture(part())
    expect(texture()).toEqual({ id: 'cracked_concrete', scale: 2, turn: 1, hex: false })
    setPartTexture(part(), 'white_stucco', MEAN)
    expect(texture()).toEqual({ id: 'white_stucco', scale: 1, turn: 0 })
  })
})

describe('compared with hex (SPEC v47 rule 4)', () => {
  it('absent, true and false are three textures', () => {
    const t = { id: 'cracked_concrete', scale: 1, turn: 0 as const }
    expect(sameTexture(t, { ...t })).toBe(true)
    expect(sameTexture(t, { ...t, hex: true })).toBe(false)
    expect(sameTexture({ ...t, hex: false }, { ...t, hex: true })).toBe(false)
    expect(sameTexture({ ...t, hex: false }, { ...t, hex: false })).toBe(true)
  })
})

describe("the brush's switch (SPEC v47 rules 5, 13)", () => {
  it('a picked texture has none; a press stores it, pressing the default does nothing; a stroke paints it', () => {
    loadBrushTexture('cracked_concrete', MEAN)
    expect(useBrush.getState().texture).not.toHaveProperty('hex')
    setBrushTextureHex(true)
    expect(useBrush.getState().texture).not.toHaveProperty('hex')
    setBrushTextureHex(false)
    expect(useBrush.getState().texture?.hex).toBe(false)
    const brush = useBrush.getState()
    expect(painted(brush, { kind: 'plaster', color: 'chalk' }, ['plaster']).texture).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0, hex: false })
    loadBrushTexture('white_stucco', MEAN)
    expect(useBrush.getState().texture).not.toHaveProperty('hex')
  })

  it('a stroke with no hex on the brush paints none', () => {
    loadBrushTexture('cracked_concrete', MEAN)
    expect(painted(useBrush.getState(), { kind: 'plaster', color: 'chalk' }, ['plaster']).texture).toEqual({ id: 'cracked_concrete', scale: 1, turn: 0 })
  })
})

describe("the street's switch (SPEC v47 rule 14)", () => {
  it('nothing without a street; off is one step stored as false, on stores none; pressing what it is does nothing', () => {
    setStreetHex(false)
    expect(labels()).toEqual([])
    putStreet('top', 'suburb')
    const steps = house().past.length
    setStreetHex(true)
    expect(house().past.length).toBe(steps)
    setStreetHex(false)
    expect(house().doc.site.context?.hex).toBe(false)
    expect(labels().at(-1)).toBe('Street hex tiling off')
    setStreetHex(true)
    expect(house().doc.site.context).not.toHaveProperty('hex')
    expect(labels().at(-1)).toBe('Street hex tiling on')
    house().undo()
    expect(house().doc.site.context?.hex).toBe(false)
  })
})
