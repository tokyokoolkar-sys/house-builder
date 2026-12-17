// v38 (SPEC v38 rules 17 and 21): wraps under copy, move and mirror.
import { beforeEach, describe, expect, it } from 'vitest'
import { copyText, parseClip } from '../../../core/clipboard'
import { mirrorGroup, moveGroup } from '../../../core/groupActions'
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { docWith, type Ends } from '../../walls/testDocs'
import { brick, wrapped, wrapsOf } from './wrapTestKit'
import { wrapLayout } from './wrapLayout'

const U: Record<string, Ends> = { u1: [0, 0, 0, 3], u2: [0, 3, 4, 3], u3: [4, 3, 4, 0] }
const doc = () => useHouse.getState().doc
const selectU = () => useUI.setState({ selected: ['u1', 'u2', 'u3'].map((id) => ({ kind: 'wall' as const, id })) })
const band = { x0: 3, x1: 6, y0: 0, y1: 2 }

beforeEach(() => {
  useHouse.getState().load(wrapped(docWith(U), 'u1', 'right', brick({ band })))
  selectU()
})

describe('wraps under copy, move and mirror', () => {
  it('a copy carries each face unwrapped, its pattern from its own start', () => {
    const at = doc().walls.u2.facade!.right!.wrap!.at
    const copy = copyText(doc(), [{ kind: 'wall', id: 'u2' }])!
    const parsed = parseClip(copy.text)!
    if (!('clip' in parsed)) throw new Error('no clip')
    const layer = parsed.clip.walls[0].facade!.right!
    expect(layer.wrap).toBeUndefined()
    expect(layer.pattern!.band).toEqual({ ...band, x0: expect.closeTo(3 - at, 9), x1: expect.closeTo(6 - at, 9) })
    // The house itself keeps its wrap.
    expect(Object.keys(wrapsOf(doc()))).toHaveLength(3)
  })

  it('a whole wrap moved keeps every face’s place in it', () => {
    const before = Object.values(wrapsOf(doc())).map((w) => w.at)
    expect(moveGroup({ x: 2, z: 1 })).toBe(true)
    const after = wrapsOf(doc())
    expect(Object.values(after).map((w) => w.at)).toEqual(before)
    expect(new Set(Object.values(after).map((w) => w.id)).size).toBe(1)
  })

  it('a whole wrap mirrored runs on round its mirrored corners, every face still in it', () => {
    const before = wrapLayout(doc(), 'w')!
    expect(mirrorGroup('x')).toBe(true)
    const after = wrapsOf(doc())
    expect(Object.keys(after)).toHaveLength(3)
    const ids = new Set(Object.values(after).map((w) => w.id))
    expect(ids.size).toBe(1)
    const layout = wrapLayout(doc(), [...ids][0])!
    // As laid out, the stored places: nothing for re-forming to move.
    for (const face of layout.faces) expect(face.at, face.face.wallId).toBe(after[`${face.face.wallId}:${face.face.side}`].at)
    expect(layout.counts.copies).toBe(before.counts.copies)
    expect(layout.face.length).toBeCloseTo(before.face.length, 9)
  })
})
