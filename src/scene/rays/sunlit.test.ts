// When the sun rays show, and what counts as a roof over the air (SPEC v51 rule 12).
import { Group, Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { pickData } from '../../core/pick'
import { covers, rayStrength } from './sunlit'

describe('the rays', () => {
  it('are light at noon and strongest at golden hour', () => {
    expect(rayStrength(56, false)).toBeGreaterThan(0)
    expect(rayStrength(8, false)).toBeGreaterThan(rayStrength(20, false))
    expect(rayStrength(20, false)).toBeGreaterThan(rayStrength(56, false))
  })

  it.each([0, -2, -5, -11, -40])('are none with the sun %d degrees high, while the sky still glows or the moon lights', (elevation) => {
    expect(rayStrength(elevation, false)).toBe(0)
  })

  it('are none under cloud', () => {
    expect(rayStrength(56, true)).toBe(0)
    expect(rayStrength(8, true)).toBe(0)
  })
})

describe('what makes the air under it indoors', () => {
  const inside = (userData: Record<string, unknown>) => {
    const group = new Group()
    group.userData = userData
    const mesh = new Mesh()
    group.add(mesh)
    return mesh
  }

  it('is any part of the house', () => {
    expect(covers(inside({}))).toBe(true)
    expect(covers(inside(pickData({ selection: { kind: 'roof', id: 'r' } })))).toBe(true)
    expect(covers(inside(pickData({ room: { levelId: 'ground' } })))).toBe(true)
  })

  it('is neither a tree, nor the street', () => {
    expect(covers(inside(pickData({ selection: { kind: 'furniture', id: 'tree' } })))).toBe(false)
    expect(covers(inside({ scenery: true }))).toBe(false)
  })
})
