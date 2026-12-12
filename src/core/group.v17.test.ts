import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from './finishes'
import { extractGroup, insertClip } from './group'
import type { Dormer, HouseDoc, RoofShape } from './types'
import { expandRepeats } from '../features/repeat/expand'
import { splitWall } from '../features/walls/graph'
import { at, docWith } from '../features/walls/testDocs'

// v17 (SPEC v17 rule 3): a roof's dormers and a low wall's height are carried by a mirror, a turn, a copy and a repeat.

const dormer = (id: string, x: number, z: number): Dormer => ({
  id,
  at: { x, z },
  width: 1.4,
  frontHeight: 1.3,
  style: 'gable',
  pitchDeg: 40,
  windowStyle: 'classic',
  panes: { across: 1, down: 1 },
  finish: DEFAULT_FINISH.wall('chalk'),
  roofFinish: DEFAULT_FINISH.slopes(false),
})

/** A gable roof on the 4 m by 3 m rectangle at the origin, carrying these dormers. */
function withRoof(dormers: Dormer[]): HouseDoc {
  const doc = docWith({})
  const roof: RoofShape = {
    id: 'r',
    levelId: 'ground',
    nodes: [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 3 },
      { x: 0, z: 3 },
    ],
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.wall('chalk'),
    dormers,
  }
  doc.roofs.r = roof
  return doc
}

/** The house after a placement of the roof's group, which must not be refused. */
function placed(doc: HouseDoc, clip: ReturnType<typeof extractGroup>['clip'], placement: Parameters<typeof insertClip>[2], options = {}): HouseDoc {
  const result = insertClip(doc, clip, placement, options)
  if ('error' in result) throw new Error(result.error)
  return result.doc
}

describe('dormers through a mirror, a turn, a copy and a repeat (SPEC v17 rule 3)', () => {
  it('a mirrored roof mirrors each dormer’s point with it', () => {
    const doc = withRoof([dormer('d1', 1, 0)])
    const clip = extractGroup(doc, [{ kind: 'roof', id: 'r' }]).clip
    const next = placed(doc, clip, { centre: { x: 0, z: 0 }, mirror: 'x' }, { replace: true })
    expect(next.roofs.r.dormers?.[0].at).toEqual({ x: -1, z: 0 })
    expect(next.roofs.r.dormers?.[0].id).toBe('d1')
  })

  it('a turned roof turns each dormer’s point with it', () => {
    const doc = withRoof([dormer('d1', 1, 0)])
    const clip = extractGroup(doc, [{ kind: 'roof', id: 'r' }]).clip
    const next = placed(doc, clip, { centre: { x: 0, z: 0 }, angle: Math.PI / 2 }, { replace: true })
    expect(next.roofs.r.dormers?.[0].at).toEqual({ x: 0, z: 1 })
  })

  it('a copy of a roof keeps its dormers under new ids, and the original keeps its own', () => {
    const doc = withRoof([dormer('d1', 1, 0)])
    const clip = extractGroup(doc, [{ kind: 'roof', id: 'r' }], { copy: true }).clip
    const next = placed(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 2, z: 0 } }, { freshIds: true })
    const copy = Object.values(next.roofs).find((roof) => roof.id !== 'r')!
    expect(copy.dormers?.map((d) => d.at)).toEqual([{ x: 3, z: 0 }])
    expect(copy.dormers?.[0].id).not.toBe('d1')
    expect(next.roofs.r.dormers?.map((d) => d.id)).toEqual(['d1'])
  })

  it('a repeat’s copy of a roof carries its dormers, moved with it under new ids', () => {
    const doc = withRoof([dormer('d1', 1, 0)])
    doc.repeats.rp = { id: 'rp', members: [{ kind: 'roof', id: 'r' }], along: { x: 6, y: 0, z: 0 }, count: 2 }
    const copies = Object.values(expandRepeats(doc).roofs).filter((roof) => roof.id !== 'r')
    expect(copies).toHaveLength(1)
    expect(copies[0].dormers?.map((d) => d.at)).toEqual([{ x: 7, z: 0 }])
    expect(copies[0].dormers?.[0].id).not.toBe('d1')
  })

  it('a low wall split in two keeps its low height on both pieces', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.low = 1.1
    const ids = splitWall(doc, doc.walls.w, [at(2, 0)]) ?? []
    expect(ids).toHaveLength(2)
    for (const id of ids) expect(doc.walls[id].low).toBe(1.1)
  })
})
