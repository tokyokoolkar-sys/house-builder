// Integration of the v10 branches (orchestrator, 2026-12-09): a shape that is selected and also on a selected wall
// travels once, and shapes on copied walls survive the clipboard.
import { describe, expect, it } from 'vitest'
import { copyText, parseClip } from '../../core/clipboard'
import { extractGroup, insertClip } from '../../core/group'
import { stackTop } from '../../core/levels'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { followWall, type Attached } from './attach'
import { newShape } from './shapeRules'
import { LOT_MAX } from '../../core/constants'

function houseWithHole(): HouseDoc {
  const doc = docWith({ w: [0, 0, 6, 0] })
  doc.shapes.s = followWall(doc, {
    ...newShape('s', 'ground', 'box', 'cut', { x: 0, z: 0 }),
    lift: 1,
    size: { x: 1, y: 1, z: 0.17 },
    attach: { wallId: 'w', offset: 2, side: 'left' },
  }) as Attached
  return doc
}

const both: Selection[] = [
  { kind: 'wall', id: 'w' },
  { kind: 'shape', id: 's' },
]
const onWall = (doc: HouseDoc, wallId: Id) => Object.values(doc.shapes).filter((s) => s.attach?.wallId === wallId)

describe('a wall and its shape selected together', () => {
  it('extract lists the shape once, with its wall', () => {
    const { clip } = extractGroup(houseWithHole(), both)
    expect(clip.shapes).toEqual([])
    expect(clip.attached?.map((s) => s.id)).toEqual(['s'])
  })

  it('a pasted copy has one shape on the new wall', () => {
    const doc = houseWithHole()
    const { clip } = extractGroup(doc, both)
    const result = insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: 3 } }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    expect(Object.keys(result.doc.shapes)).toHaveLength(2)
    const newWall = Object.keys(result.doc.walls).find((id) => id !== 'w')!
    expect(onWall(result.doc, newWall)).toHaveLength(1)
  })
})

describe('the clipboard', () => {
  it('keeps the shapes on a copied wall', () => {
    const doc = houseWithHole()
    const copied = copyText(doc, [{ kind: 'wall', id: 'w' }])!
    const parsed = parseClip(copied.text)
    if (!parsed || !('clip' in parsed)) throw new Error('not a clip')
    expect(parsed.clip.attached?.map((s) => s.attach.wallId)).toEqual(['w'])
    const result = insertClip(doc, parsed.clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: 3 } }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    expect(Object.keys(result.doc.shapes)).toHaveLength(2)
  })

  it('refuses a shape listed both free and on a wall', () => {
    const doc = houseWithHole()
    const value = JSON.parse(copyText(doc, [{ kind: 'wall', id: 'w' }])!.text)
    value.clip.shapes = value.clip.attached
    expect(parseClip(JSON.stringify(value))).toBeNull()
  })

  it('a shape copied without its wall comes off it where it stood', () => {
    const doc = houseWithHole()
    const { clip } = extractGroup(doc, [{ kind: 'shape', id: 's' }])
    const result = insertClip(doc, clip, { centre: { x: 0, z: 0 } }, { freshIds: true })
    if ('error' in result) throw new Error(result.error)
    const copy = Object.values(result.doc.shapes).find((s) => s.id !== 's')!
    expect(copy.attach).toBeUndefined()
    expect(copy.at.x).toBeCloseTo(2)
  })
})

describe('review fixes (2026-12-09)', () => {
  it('a shape moved without its wall follows a heal that joins its wall into another', () => {
    const doc = docWith({ A: [0, 0, 2, 0], B: [2, 0, 4, 0], C: [2, 0, 2, 2] })
    doc.shapes.sB = followWall(doc, {
      ...newShape('sB', 'ground', 'box', 'cut', { x: 0, z: 0 }),
      lift: 1,
      size: { x: 1, y: 1, z: 0.17 },
      attach: { wallId: 'B', offset: 1, side: 'left' },
    }) as Attached
    const selected: Selection[] = [
      { kind: 'wall', id: 'C' },
      { kind: 'shape', id: 'sB' },
    ]
    const result = insertClip(doc, extractGroup(doc, selected).clip, { centre: { x: 0, z: 0 }, offset: { x: 0, z: -4 } }, { replace: true })
    if ('error' in result) throw new Error(result.error)
    const shape = result.doc.shapes.sB
    expect(result.doc.walls[shape.attach!.wallId]).toBeDefined()
    expect(shape.at.x).toBeCloseTo(3)
  })

  it('a save pulls a shape back into its limits', () => {
    const doc = houseWithHole()
    doc.shapes.s.attach!.offset = 999
    doc.shapes.f = { ...newShape('f', 'ground', 'box', 'solid', { x: 1e5, z: 0 }), lift: -5 }
    doc.shapes.g = { ...newShape('g', 'ground', 'box', 'solid', { x: 0, z: 0 }), lift: 1e6 }
    const read = parseDoc(JSON.stringify(doc))
    if (read instanceof Error) throw read
    expect(read.shapes.s.attach!.offset).toBe(6)
    // v19: the lot grows to fit (SPEC v19 rule 4), up to the 60 m lot, and a centre past that is pulled onto it.
    expect(read.shapes.f.at.x).toBe(LOT_MAX / 2)
    expect(read.lot.w).toBe(LOT_MAX)
    expect(read.shapes.f.lift).toBe(0)
    expect(read.shapes.g.lift).toBe(stackTop(read))
  })
})

describe('the history', () => {
  it('records no undo step for a change that changes nothing', () => {
    useHouse.getState().load(houseWithHole())
    const before = useHouse.getState().past.length
    useHouse.getState().commit('Turn shape', () => {})
    expect(useHouse.getState().past.length).toBe(before)
  })
})
