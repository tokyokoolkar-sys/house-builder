import { describe, expect, it } from 'vitest'
import { parseClip, copyText } from './clipboard'
import { extractGroup, insertClip, type Placement } from './group'
import { addOpening, docWith } from '../features/walls/testDocs'
import type { Facade, FreeShape, HouseDoc, Selection } from './types'

const layer: Facade = { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: '#f6f1e7' } }

const box = (id: string, x: number, join?: string): FreeShape => ({
  id,
  levelId: 'ground',
  kind: 'box',
  mode: 'solid',
  at: { x, z: 0 },
  lift: 0,
  size: { x: 1, y: 1, z: 1 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
  ...(join === undefined ? {} : { join }),
})

const shapesDoc = (...shapes: FreeShape[]): HouseDoc => {
  const doc = docWith({})
  for (const s of shapes) doc.shapes[s.id] = s
  return doc
}
const picked = (...ids: string[]): Selection[] => ids.map((id) => ({ kind: 'shape', id }))
const move = (dx: number, dz: number): Placement => ({ centre: { x: 0, z: 0 }, offset: { x: dx, z: dz } })
const doneOf = (result: ReturnType<typeof insertClip>): HouseDoc => {
  if (!('doc' in result)) throw new Error(result.error)
  return result.doc
}

describe('v16 facades in groups', () => {
  it('mirroring a wall keeps its facade on the face its finish is on', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.facade = { left: layer }
    const { clip } = extractGroup(doc, [{ kind: 'wall', id: 'w' }])
    const mirrored = Object.values(doneOf(insertClip(doc, clip, { centre: { x: 0, z: 0 }, mirror: 'x' }, { replace: true })).walls)
    expect(mirrored).toHaveLength(1)
    expect(mirrored[0].finish).toEqual(doc.walls.w.finish)
    expect(mirrored[0].facade).toEqual({ left: layer })
  })
})

describe('v16 joins in groups', () => {
  it('pasting joined shapes gives the copies one new join between them', () => {
    const doc = shapesDoc(box('s1', 0, 'j'), box('s2', 2, 'j'), box('s3', -2))
    const { clip } = extractGroup(doc, picked('s1', 's2'))
    const after = doneOf(insertClip(doc, clip, move(0, 5), { freshIds: true }))
    const copies = Object.values(after.shapes).filter((s) => !['s1', 's2', 's3'].includes(s.id))
    expect(copies).toHaveLength(2)
    expect(copies[0].join).toBeDefined()
    expect(copies[0].join).not.toBe('j')
    expect(copies[1].join).toBe(copies[0].join)
  })

  it('a copy of one joined shape whose partner was not copied loses its join', () => {
    const doc = shapesDoc(box('s1', 0, 'j'), box('s2', 2, 'j'))
    const { clip } = extractGroup(doc, picked('s1'))
    const after = doneOf(insertClip(doc, clip, move(0, 5), { freshIds: true }))
    const copy = Object.values(after.shapes).find((s) => s.id !== 's1' && s.id !== 's2')
    expect(copy).toBeDefined()
    expect(copy).not.toHaveProperty('join')
  })

  it('moving joined shapes keeps their join', () => {
    const doc = shapesDoc(box('s1', 0, 'j'), box('s2', 2, 'j'))
    const { clip } = extractGroup(doc, picked('s1', 's2'))
    const after = doneOf(insertClip(doc, clip, move(0, 5), { replace: true }))
    expect(Object.values(after.shapes).map((s) => s.join)).toEqual(['j', 'j'])
  })
})

describe('v16 openings in the clipboard', () => {
  it('a lone round window or arch copied and read back keeps its shape and rise', () => {
    const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'o', 'w', 2, 'windowSmall')
    doc.openings.o = { ...doc.openings.o, shape: 'arch', rise: 0.4 }
    const copy = copyText(doc, [{ kind: 'opening', id: 'o' }])
    const parsed = parseClip(copy?.text ?? '')
    expect(parsed).not.toBeNull()
    expect(parsed).toHaveProperty('opening')
    expect(parsed && 'opening' in parsed ? parsed.opening : null).toMatchObject({ shape: 'arch', rise: 0.4 })
  })
})
