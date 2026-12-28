// v40 (SPEC v40 rules 3-4): picking, scaling, turning and removing a part's catalog texture, each one commit.
import { beforeEach, describe, expect, it } from 'vitest'
import { CATALOG_CAP, meanHex } from '../features/catalog/catalogRules'
import { emptyDoc } from './doc'
import {
  furniturePart,
  removePartTexture,
  setPartColor,
  setPartKind,
  setPartTexture,
  setPartTextureScale,
  slabEdgePart,
  storeySlabEdgePart,
  turnPartTexture,
  wallSidePart,
} from './finishEdit'
import { useHouse } from './store'
import type { Wall } from './types'

const MEAN: [number, number, number] = [0.2, 0.1, 0.05]

const wall = (id: string): Wall => ({
  id,
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'brick', color: '#a85d42' }, right: { kind: 'plaster', color: 'chalk' } },
})

beforeEach(() => {
  const doc = emptyDoc()
  doc.walls.w = wall('w')
  doc.furniture.sofa = { id: 'sofa', levelId: 'ground', kind: 'sofa-3', at: { x: 0, z: 0 }, rotationDeg: 0, width: 2, depth: 0.9, height: 0.8 }
  useHouse.getState().load(doc)
})

const house = () => useHouse.getState()
const labels = () => house().past.map((entry) => entry.label)
const left = () => house().doc.walls.w.finish.left
const part = () => wallSidePart('w', 'left')

describe('setPartTexture (rule 3)', () => {
  it('is one commit: the texture at scale 1, no turn, the colour its mean, the kind kept', () => {
    expect(setPartTexture(part(), 'red_brick', MEAN)).toBe('picked')
    expect(left()).toEqual({ kind: 'brick', color: meanHex(MEAN), texture: { id: 'red_brick', scale: 1, turn: 0 } })
    expect(labels()).toEqual(['Wall texture'])
    house().undo()
    expect(left()).toEqual({ kind: 'brick', color: '#a85d42' })
  })

  it('does not add the mean to the recent colours', () => {
    setPartTexture(part(), 'red_brick', MEAN)
    expect(house().doc.customColors).toEqual([])
  })

  it('commits nothing for the texture already on, at scale 1 and no turn', () => {
    setPartTexture(part(), 'red_brick', MEAN)
    expect(setPartTexture(part(), 'red_brick', MEAN)).toBe('unchanged')
    expect(labels()).toEqual(['Wall texture'])
  })

  it('a pick of the same texture at another scale or turn starts it again at 1 and no turn', () => {
    setPartTexture(part(), 'red_brick', MEAN)
    setPartTextureScale(part(), 3)
    expect(setPartTexture(part(), 'red_brick', MEAN)).toBe('picked')
    expect(left().texture).toEqual({ id: 'red_brick', scale: 1, turn: 0 })
  })

  it('stores a part that stored nothing (furniture in its default)', () => {
    expect(house().doc.furniture.sofa.finish).toBeUndefined()
    expect(setPartTexture(furniturePart('sofa'), 'fabric_pattern_07:col_1', MEAN)).toBe('picked')
    expect(house().doc.furniture.sofa.finish?.texture?.id).toBe('fabric_pattern_07:col_1')
  })

  it('refuses an id that cannot be one', () => {
    expect(setPartTexture(part(), '../evil', MEAN)).toBe('unchanged')
    expect(labels()).toEqual([])
  })

  it('does nothing for an object that is gone', () => {
    expect(setPartTexture(wallSidePart('gone', 'left'), 'red_brick', MEAN)).toBe('unchanged')
  })
})

describe('an unset part (rule 2)', () => {
  it('a colour picked on it keeps the stand-in’s kind, not its texture', () => {
    house().commit('Level', (draft) => void draft.levels.push({ id: 'up', height: 3 }))
    const ceiling = { kind: 'brick' as const, color: '#a85d42' as const, texture: { id: 'red_brick', scale: 1, turn: 0 as const } }
    const edge = slabEdgePart('up', () => ceiling)
    expect(edge.unset?.(house().doc)).toBe(true)
    expect(setPartColor(edge, 'sage')).toBe(true)
    expect(house().doc.levels.find((level) => level.id === 'up')?.slabEdge).toEqual({ kind: 'brick', color: 'sage' })
  })

  it("v56: a storey's slab edge set beside a single one painted by itself: the same colour picked is a change, and it keeps its texture", () => {
    const own = { kind: 'brick' as const, color: '#a85d42' as const, texture: { id: 'red_brick', scale: 2, turn: 1 as const } }
    house().commit('Level', (draft) => void draft.levels.push({ id: 'up', height: 3, slabEdge: own }))
    const storey = storeySlabEdgePart('up', () => own)
    expect(setPartColor(storey, own.color)).toBe(false)
    house().commit('Void', (draft) => {
      draft.voids.v = { id: 'v', levelId: 'up', nodes: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], railing: false, railingFinish: { kind: 'painted', color: 'chalk' }, rim: { kind: 'plaster', color: 'rose' } }
    })
    expect(setPartColor(storey, own.color)).toBe(true)
    expect(house().doc.levels[1].slabEdge).toEqual(own)
    expect(Object.hasOwn(house().doc.voids.v, 'rim')).toBe(false)
  })
})

describe('the cap (rule 4)', () => {
  /** walls t0..t(n-1), each left side wearing texture id_<i> */
  function fill(n: number) {
    house().commit('Fill', (draft) => {
      for (let i = 0; i < n; i++) {
        draft.walls[`t${i}`] = wall(`t${i}`)
        draft.walls[`t${i}`].finish.left.texture = { id: `id_${String(i).padStart(2, '0')}`, scale: 1, turn: 0 }
      }
    })
  }

  it('refuses a 17th id with nothing committed', () => {
    fill(CATALOG_CAP)
    const before = labels().length
    expect(setPartTexture(part(), 'red_brick', MEAN)).toBe('full')
    expect(labels().length).toBe(before)
    expect(left().texture).toBeUndefined()
  })

  it('allows an id the house already uses, at any scale or turn', () => {
    fill(CATALOG_CAP)
    expect(setPartTexture(part(), 'id_03', MEAN)).toBe('picked')
    expect(setPartTextureScale(part(), 0.5)).toBe(true)
  })

  it('allows a new id in place of the only use of another (the house stays at 16)', () => {
    fill(CATALOG_CAP)
    expect(setPartTexture(wallSidePart('t0', 'left'), 'red_brick', MEAN)).toBe('picked')
    expect(house().doc.walls.t0.finish.left.texture?.id).toBe('red_brick')
  })

  it('refuses a new id in a house already over the cap, and allows one it uses', () => {
    fill(CATALOG_CAP + 3)
    expect(setPartTexture(wallSidePart('t0', 'left'), 'red_brick', MEAN)).toBe('full')
    expect(setPartTexture(part(), 'id_18', MEAN)).toBe('picked')
  })
})

describe('scale, turn and remove (rule 3)', () => {
  beforeEach(() => {
    setPartTexture(part(), 'red_brick', MEAN)
  })

  it('scale: one commit, held within 0.1..10, nothing when unchanged', () => {
    expect(setPartTextureScale(part(), 2.5)).toBe(true)
    expect(left().texture?.scale).toBe(2.5)
    expect(setPartTextureScale(part(), 50)).toBe(true)
    expect(left().texture?.scale).toBe(10)
    expect(setPartTextureScale(part(), 0)).toBe(true)
    expect(left().texture?.scale).toBe(0.1)
    expect(setPartTextureScale(part(), 0.1)).toBe(false)
    expect(setPartTextureScale(part(), Number.NaN)).toBe(false)
    expect(labels()).toEqual(['Wall texture', 'Wall texture scale', 'Wall texture scale', 'Wall texture scale'])
  })

  it('scale keeps two decimals', () => {
    setPartTextureScale(part(), 1.23456)
    expect(left().texture?.scale).toBe(1.23)
  })

  it('turn: a quarter turn a commit, back to none after four', () => {
    for (const turn of [1, 2, 3, 0]) {
      expect(turnPartTexture(part())).toBe(true)
      expect(left().texture?.turn).toBe(turn)
    }
    expect(labels().filter((l) => l === 'Wall texture turn')).toHaveLength(4)
  })

  it('remove: one commit, leaving the kind and the colour', () => {
    expect(removePartTexture(part())).toBe(true)
    expect(left()).toEqual({ kind: 'brick', color: meanHex(MEAN) })
    expect(left()).not.toHaveProperty('texture')
    expect(labels()).toEqual(['Wall texture', 'Wall texture removed'])
  })

  it('none of them commit on a part without a texture', () => {
    removePartTexture(part())
    const before = labels().length
    expect(setPartTextureScale(part(), 2)).toBe(false)
    expect(turnPartTexture(part())).toBe(false)
    expect(removePartTexture(part())).toBe(false)
    expect(labels().length).toBe(before)
  })

  it('a colour or kind change keeps the texture (rule 2: a finish rebuilt keeps it)', () => {
    expect(setPartColor(part(), 'sage')).toBe(true)
    expect(left().texture?.id).toBe('red_brick')
    expect(setPartKind(part(), 'stone')).toBe(true)
    expect(left()).toMatchObject({ kind: 'stone', texture: { id: 'red_brick' } })
  })
})
