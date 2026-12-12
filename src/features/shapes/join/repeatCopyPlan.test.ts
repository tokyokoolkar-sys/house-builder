import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import type { FreeShape, HouseDoc, Repeat } from '../../../core/types'
import { newShape } from '../shapeRules'
import { repeatCopyPlan } from './repeatJoins'
import { unionGroups } from './joins'

const box = (id: string, x: number, join?: string): FreeShape => ({
  ...newShape(id, 'ground', 'box', 'solid', { x, z: 0 }),
  size: { x: 2, y: 2, z: 2 },
  ...(join === undefined ? {} : { join }),
})

/** Two 2 m boxes joined as "j", repeated four times along x (three copies besides the original). */
function joinedRepeat(): HouseDoc {
  const doc = emptyDoc()
  doc.shapes.a = box('a', 0, 'j')
  doc.shapes.b = box('b', 1, 'j')
  const repeat: Repeat = { id: 'r', members: [{ kind: 'shape', id: 'a' }, { kind: 'shape', id: 'b' }], along: { x: 3, y: 0, z: 0 }, count: 4 }
  doc.repeats.r = repeat
  return doc
}

describe('a repeat of a joined set draws unions, not copies (SPEC v16 rule 17)', () => {
  it('draws three copy unions and the original union, and no separate copies of the joined members', () => {
    const doc = joinedRepeat()
    const plan = repeatCopyPlan(doc, true, {})
    expect(plan.unions).toHaveLength(3)
    expect(new Set(plan.unions.map((union) => union.copy.key)).size).toBe(3)
    expect([...plan.unioned].sort()).toEqual(['r/a', 'r/b'])
    // The original is the join's own union, drawn by JoinMeshes: one group of the two members.
    const originals = [...unionGroups(doc.shapes).values()]
    expect(originals).toHaveLength(1)
    expect(originals[0].map((shape) => shape.id)).toEqual(['a', 'b'])
  })

  it('falls back to the members\' own copies while the library is out, or when a copy could not be made', () => {
    const doc = joinedRepeat()
    expect(repeatCopyPlan(doc, false, {})).toEqual({ unions: [], unioned: new Set() })
    const [first] = repeatCopyPlan(doc, true, {}).unions
    const failed = repeatCopyPlan(doc, true, { [first.copy.key]: true })
    // The unions stay mounted (a failed one draws nothing), but the members draw their copies one by one.
    expect(failed.unions).toHaveLength(3)
    expect(failed.unioned.size).toBe(0)
  })

  it('leaves a repeat of an unjoined box as it was: no unions, its copies drawn one by one', () => {
    const doc = emptyDoc()
    doc.shapes.c = box('c', 0)
    doc.repeats.r = { id: 'r', members: [{ kind: 'shape', id: 'c' }], along: { x: 3, y: 0, z: 0 }, count: 4 }
    const plan = repeatCopyPlan(doc, true, {})
    expect(plan.unions).toEqual([])
    expect(plan.unioned.size).toBe(0)
  })
})
