// v48 (SPEC v48 rules 5, 6, 9): followers in copies, moves and selections.
import { describe, expect, it } from 'vitest'
import { copyText, parseClip } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { extractGroup, insertClip, type Clip } from '../../core/group'
import { movingClip } from '../../core/groupActions'
import type { FloorShape, HouseDoc, Selection, Vec2 } from '../../core/types'
import { followingNote, unfollowed, withFollowerParts } from './group'
import { newFollower } from './pairs'
import { settleFollowers } from './settle'

const at = (x: number, z: number): Vec2 => ({ x, z })
const floor = (id: string, levelId: string, nodes: Vec2[]): FloorShape =>
  ({ id, levelId, nodes, finish: { kind: 'oak', color: '#b98a5e' }, height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } }) as FloorShape

/** Floor f on the ground with its floor above (follower F), settled. */
function house(): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'up', height: 3 },
  ]
  doc.floors.f = floor('f', 'ground', [at(0, 0), at(4, 0), at(4, 4), at(0, 4)])
  const draft = structuredClone(doc)
  draft.followers = { F: newFollower('F', 'floor-floor', 'f') }
  settleFollowers(doc, draft)
  return draft
}

const above = (doc: HouseDoc) => Object.values(doc.floors).find((f) => f.levelId === 'up')!
const both = (doc: HouseDoc): Selection[] => [
  { kind: 'floor', id: 'f' },
  { kind: 'floor', id: above(doc).id },
]

/** A paste of `clip` 6 m along x, as Duplicate places it, settled as the commit would. */
function pasted(doc: HouseDoc, clip: Clip, mirror?: 'x'): HouseDoc {
  const result = insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 6, z: 0 }, ...(mirror ? { mirror } : {}) }, { freshIds: true })
  if ('error' in result) throw new Error(result.error)
  const next = structuredClone(result.doc)
  settleFollowers(doc, next)
  return next
}

describe('copies (SPEC v48 rule 9)', () => {
  it('a source copied with its follower part: the copy follows the copied source', () => {
    const doc = house()
    const { clip } = extractGroup(doc, both(doc), { copy: true })
    expect(clip.followers).toHaveLength(1)
    const next = pasted(doc, clip)
    expect(Object.keys(next.followers!)).toHaveLength(2)
    const copy = Object.values(next.followers!).find((f) => f.id !== 'F')!
    const source = next.floors[copy.source]
    expect(source.nodes[0]).toEqual(at(6, 0))
    const part = Object.values(next.floors).find((f) => f.follower === copy.id)!
    expect(part.nodes[0]).toEqual(at(6, 0))
    expect(part.levelId).toBe('up')
  })

  it('a follower part copied alone is an ordinary copy', () => {
    const doc = house()
    const { clip } = extractGroup(doc, [{ kind: 'floor', id: above(doc).id }], { copy: true })
    expect(clip.followers).toBeUndefined()
    const next = pasted(doc, clip)
    expect(Object.keys(next.followers!)).toEqual(['F'])
    const copies = Object.values(next.floors).filter((f) => f.levelId === 'up' && f.follower === undefined)
    expect(copies).toHaveLength(1)
  })

  it('a source copied alone has no followers', () => {
    const doc = house()
    const { clip } = extractGroup(doc, [{ kind: 'floor', id: 'f' }], { copy: true })
    const next = pasted(doc, clip)
    expect(Object.keys(next.followers!)).toEqual(['F'])
  })

  it('carries its followers through the clipboard', () => {
    const doc = house()
    const copied = copyText(doc, both(doc))!
    const read = parseClip(copied.text)
    expect(read && 'clip' in read ? read.clip.followers : undefined).toHaveLength(1)
  })
})

describe('moving (SPEC v48 rule 6)', () => {
  it('a group holding a follower part but not its source moves without it', () => {
    const doc = house()
    expect(unfollowed(doc, both(doc))).toEqual([{ kind: 'floor', id: 'f' }])
    expect(movingClip(doc, both(doc)).floors.map((f) => f.id)).toEqual(['f'])
  })

  it('a follower part alone has no move of its own, and says why', () => {
    const doc = house()
    expect(followingNote(doc, [{ kind: 'floor', id: above(doc).id }])).toBe('Follows its floor: Unlink to move it')
    expect(followingNote(doc, both(doc))).toBeNull()
  })

  it('the source moved moves the follower part with it in the same step', () => {
    const doc = house()
    const result = insertClip(doc, movingClip(doc, both(doc)), { centre: { x: 0, z: 0 }, offset: { x: 2, z: 0 } }, { replace: true })
    if ('error' in result) throw new Error(result.error)
    const next = structuredClone(result.doc)
    settleFollowers(doc, next)
    expect(above(next).nodes[0]).toEqual(at(2, 0))
    expect(above(next).id).toBe(above(doc).id)
  })
})

describe('selecting (SPEC v48 rule 5)', () => {
  it('takes every part of a follower with any one of them', () => {
    const doc = house()
    const first = above(doc).id
    doc.floors.g = { ...doc.floors[first], id: 'g' }
    expect(withFollowerParts(doc, [{ kind: 'floor', id: 'g' }]).map((s) => s.id)).toEqual(['g', first])
    expect(withFollowerParts(doc, [{ kind: 'floor', id: 'f' }])).toEqual([{ kind: 'floor', id: 'f' }])
  })
})
