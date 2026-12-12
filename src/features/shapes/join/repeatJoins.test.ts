import { beforeAll, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { loadManifold, solidInfo, unionGeometry } from '../../../core/csg'
import type { FreeShape, HouseDoc, Repeat } from '../../../core/types'
import { shapeLocalGeometry } from '../geometry'
import { newShape } from '../shapeRules'
import { shapePose } from '../geometry'
import { copyPoses, repeatJoins } from './repeatJoins'
import { joinKey } from './joins'

beforeAll(async () => {
  await loadManifold()
})

/** Two 2 m boxes, 1 m apart, joined as "j", and repeated four times along x, 3 m a step (three copies besides the original). */
function house(): { doc: HouseDoc; repeat: Repeat } {
  const doc = emptyDoc()
  const box = (id: string, x: number): FreeShape => ({ ...newShape(id, 'ground', 'box', 'solid', { x, z: 0 }), size: { x: 2, y: 2, z: 2 }, join: 'j' })
  doc.shapes.a = box('a', 0)
  doc.shapes.b = box('b', 1)
  const repeat: Repeat = { id: 'r', members: [{ kind: 'shape', id: 'a' }, { kind: 'shape', id: 'b' }], along: { x: 3, y: 0, z: 0 }, count: 4 }
  doc.repeats.r = repeat
  return { doc, repeat }
}

describe('a repeat of a joined set (SPEC v16 rule 17)', () => {
  it('has one union per copy step, keyed apart from the originals and from each other', () => {
    const { doc, repeat } = house()
    const [join] = repeatJoins(doc, repeat)
    expect(join.key).toBe(joinKey('ground', 'j'))
    expect(join.copies).toHaveLength(3)
    const keys = join.copies.map((copy) => copy.key)
    expect(new Set(keys).size).toBe(3)
    expect(keys).not.toContain('j')
  })

  it('draws each copy step as its own union of that step, the same as the original (volume 12 m³)', () => {
    const { doc, repeat } = house()
    const [join] = repeatJoins(doc, repeat)
    const unions = [undefined, ...join.copies].map((copy) => {
      const poses = copy ? copyPoses(doc, join, copy) : join.members.map((member) => shapePose(doc, member))
      const parts = join.members.map((member, k) => shapeLocalGeometry(member).applyMatrix4(poses[k]))
      return unionGeometry(parts)
    })
    expect(unions).toHaveLength(4)
    for (const union of unions) {
      if (union instanceof Error) throw union
      const info = solidInfo(union)
      if (info instanceof Error) throw info
      expect(Math.abs(info.volume - 12) / 12).toBeLessThan(0.001)
    }
    // The copies stand where their steps put them: the third copy's union starts 9 m along x.
    const third = unions[3]
    if (third instanceof Error) throw third
    third.computeBoundingBox()
    expect(third.boundingBox!.min.x).toBeCloseTo(9 - 1, 5)
  })

  it('leaves out a join with one member in the repeat', () => {
    const { doc, repeat } = house()
    repeat.members = [{ kind: 'shape', id: 'a' }]
    expect(repeatJoins(doc, repeat)).toEqual([])
  })
})

