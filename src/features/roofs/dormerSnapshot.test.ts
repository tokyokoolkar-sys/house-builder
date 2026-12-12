// Every saved dormer keeps its shape (SPEC v19 rule 3): v19's dormer changes are made when placing, never when drawing.
import { describe, expect, it } from 'vitest'
import { levelTop } from '../../core/levels'
import { referenceHouses } from '../../dev/referenceHouses'
import { DORMERS_BEFORE_V19 } from './dormerSnapshot.data'
import { fittedDormers } from './dormers'

describe('the reference houses’ dormers', () => {
  it('fit with exactly the shapes they had before v19', () => {
    const now: Record<string, unknown> = {}
    for (const [name, doc] of Object.entries(referenceHouses()))
      for (const roof of Object.values(doc.roofs)) {
        if (!roof.dormers?.length) continue
        now[`${name}/${roof.id}`] = fittedDormers(roof, levelTop(doc, roof.levelId)).map(({ dormer, shape }) => ({
          id: dormer.id,
          shape: { ...shape, face: { plane: shape.face.plane, h: shape.face.h, g: shape.face.g } },
        }))
      }
    expect(Object.keys(now).length).toBeGreaterThan(0)
    // Through JSON, as the snapshot was taken: −0 reads as 0 there.
    expect(JSON.parse(JSON.stringify(now))).toEqual(DORMERS_BEFORE_V19)
  })
})
