import { Group, Mesh } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { facadeSidePart } from '../../core/finishEdit'
import { pickData, pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { selectableIn } from '../../core/lockFlags'
import { docWith } from '../walls/testDocs'
import { isLockedHit, paintStroke, partLabel, targetAt, type Brush } from './brush'

const trim: Brush = { family: 'trim', kind: 'metal', color: 'ink', colourOnly: false }
const louvre = { kind: 'louvreV' as const, gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15 }

/** A 4 m wall with a layer on each face, the left one painted cream and the right one boards. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  doc.walls.w.facade = {
    left: { ...louvre, finish: { kind: 'painted', color: 'chalk' } },
    right: { ...louvre, kind: 'boards', finish: { kind: 'painted', color: 'chalk' } },
  }
  return doc
}

beforeEach(() => useHouse.getState().load(house()))

describe('the facade layer under the brush (SPEC v16 rule 14)', () => {
  it('painting facadeA sets only the left facade finish', () => {
    const target = targetAt(house(), { selection: { kind: 'wall', id: 'w' } }, 'facadeA', { x: 2, z: 0 })!
    paintStroke([target], trim)
    const doc = useHouse.getState().doc
    expect(doc.walls.w.facade?.left?.finish).toEqual({ kind: 'metal', color: 'ink' })
    expect(doc.walls.w.facade?.right?.finish).toEqual({ kind: 'painted', color: 'chalk' })
    expect(doc.walls.w.finish.left.color).toBe('chalk')
  })

  it('a facade part with no layer on its side is nothing to paint', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    expect(targetAt(doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeB', { x: 2, z: 0 })).toBeNull()
    expect(facadeSidePart('w', 'right').read(doc)).toBeUndefined()
  })

  it('names the facade parts by their own labels', () => {
    const doc = house()
    expect(partLabel(doc, targetAt(doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeA', { x: 2, z: 0 })!)).toBe('Pattern · Side A')
    expect(partLabel(doc, targetAt(doc, { selection: { kind: 'wall', id: 'w' } }, 'facadeB', { x: 2, z: 0 })!)).toBe('Pattern · Side B')
  })

  it('a pick on a layer member gives the wall and its facade part', () => {
    const wallGroup = new Group()
    wallGroup.userData = pickData({ selection: { kind: 'wall', id: 'w' } })
    const member = new Mesh()
    member.userData = pickData({ part: 'facadeA' })
    wallGroup.add(member)
    expect(pickOf(member)).toMatchObject({ selection: { kind: 'wall', id: 'w' }, part: 'facadeA' })
  })

  it("a locked wall's layer is not selectable on its own, and the brush leaves it alone", () => {
    const doc = house()
    doc.walls.w.locked = true
    expect(selectableIn(doc, { kind: 'wall', id: 'w' })).toBe(false)
    expect(isLockedHit(doc, { selection: { kind: 'wall', id: 'w' }, part: 'facadeA' })).toBe(true)
  })
})
