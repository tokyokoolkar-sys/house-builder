import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from './finishes'
import { extractGroup, insertClip } from './group'
import type { HouseDoc, Railing, Vec2 } from './types'
import { docWith } from '../features/walls/testDocs'

/** A railing's points after a placement (a mirror, a turn, or both), round-tripped through a clip as a paste does. */
function placedNodes(nodes: Vec2[], placement: { centre: Vec2; mirror?: 'x' | 'z'; angle?: number }): Vec2[] {
  const doc: HouseDoc = docWith({})
  const railing: Railing = { id: 'r', levelId: 'ground', nodes, kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() }
  doc.railings.r = railing
  const res = insertClip(doc, extractGroup(doc, [{ kind: 'railing', id: 'r' }]).clip, placement, { replace: true }) as { doc?: HouseDoc; problem?: string }
  if (!res.doc) throw new Error(res.problem ?? 'refused')
  // +0 turns a -0 into 0, which toEqual tells apart.
  return res.doc.railings.r.nodes.map((p) => ({ x: p.x + 0, z: p.z + 0 }))
}

const line2: Vec2[] = [{ x: 0, z: 0 }, { x: 3, z: 0 }]
const line3: Vec2[] = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 2 }]
const line5: Vec2[] = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 4, z: 1 }, { x: 4, z: 3 }]

describe('a mirrored or turned railing keeps the order of its points (v15 rule 12 paste)', () => {
  it.each([
    ['2 points', line2],
    ['3 points', line3],
    ['5 points', line5],
  ])('%s, mirrored in x, keeps its order', (_, nodes) => {
    const want = nodes.map((p) => ({ x: -p.x + 0, z: p.z + 0 }))
    expect(placedNodes(nodes, { centre: { x: 0, z: 0 }, mirror: 'x' })).toEqual(want)
  })

  it.each([
    ['2 points', line2],
    ['3 points', line3],
    ['5 points', line5],
  ])('%s, mirrored in z, keeps its order', (_, nodes) => {
    const want = nodes.map((p) => ({ x: p.x + 0, z: -p.z + 0 }))
    expect(placedNodes(nodes, { centre: { x: 0, z: 0 }, mirror: 'z' })).toEqual(want)
  })

  it('the 3-point railing mirrored in x is the example: (0,0) (-3,0) (-3,2)', () => {
    expect(placedNodes(line3, { centre: { x: 0, z: 0 }, mirror: 'x' })).toEqual([{ x: 0, z: 0 }, { x: -3, z: 0 }, { x: -3, z: 2 }])
  })

  it('a quarter turn keeps the order too', () => {
    const turned = placedNodes(line3, { centre: { x: 0, z: 0 }, angle: Math.PI / 2 })
    expect(turned).toEqual([{ x: 0, z: 0 }, { x: 0, z: 3 }, { x: -2, z: 3 }])
  })
})
