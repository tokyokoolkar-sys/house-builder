// v48 (save v30, SPEC v48 rule 1): followers and the parts they made. A file before v30 reads with none (any such
// fields in it ignored); from v30, what does not hold is dropped, never refused, and nothing moves.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { docText, parseDoc } from './save'
import type { FloorShape, Follower, HouseDoc } from './types'

type Raw = Record<string, unknown>
const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

const floor = (id: string, levelId: string, patch: Partial<FloorShape> = {}): FloorShape =>
  ({
    id,
    levelId,
    nodes: [
      { x: 0, z: 0 },
      { x: 4, z: 0 },
      { x: 4, z: 4 },
      { x: 0, z: 4 },
    ],
    finish: { kind: 'oak', color: '#b98a5e' },
    height: 0,
    sideFinish: { kind: 'plaster', color: 'chalk' },
    ...patch,
  }) as FloorShape

/** Floor f on the ground and its floor above, g, made by follower F. */
function house(follower: Partial<Follower> = {}): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [
    { id: 'ground', height: 3 },
    { id: 'up', height: 3 },
  ]
  doc.floors = { f: floor('f', 'ground'), g: floor('g', 'up', { follower: 'F' }) }
  doc.followers = { F: { id: 'F', pair: 'floor-floor', source: 'f', inset: 0, ...follower } as Follower }
  return doc
}

describe('save v30: followers (SPEC v48 rule 1)', () => {
  it('a new house is v30, and writes no followers while it has none', () => {
    expect(emptyDoc().version).toBe(33)
    expect('followers' in raw(emptyDoc())).toBe(false)
    expect('followers' in raw({ ...emptyDoc(), followers: {} })).toBe(false)
  })

  it('a follower and its part round-trip', () => {
    const doc = house({ inset: 0.25 } as Partial<Follower>)
    const back = read(raw(doc))
    expect(back.followers).toEqual(doc.followers)
    expect(back.floors.g.follower).toBe('F')
  })

  it.each([
    { pair: 'wall-floor', side: 'right', run: true, width: 2 },
    { pair: 'wall-roof', side: 'left', depth: 1.5, style: 'shed' },
    { pair: 'wall-columns', side: 'left', setOut: 1, spacing: 2.5 },
    { pair: 'wall-facade', side: 'right', setOut: 0.6 },
    { pair: 'floor-roof', style: 'hip' },
    { pair: 'floor-columns', setIn: 0.2, spacing: 3 },
    { pair: 'floor-facade', setIn: 0.1 },
    { pair: 'roof-columns', setIn: 0.15, spacing: 3 },
    { pair: 'roof-facade', depth: 1 },
  ])('a $pair follower reads back as written', (settings) => {
    const doc = emptyDoc()
    doc.walls.w = { id: 'w', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } } as HouseDoc['walls'][string]
    doc.floors.f = floor('f', 'ground')
    doc.roofs.r = {
      ...{ id: 'r', levelId: 'ground', nodes: floor('r', 'ground').nodes, bulges: [0, 0, 0, 0], style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true },
      ...{ overhangs: [0, 0, 0, 0], baseOffset: 0, slabThickness: 0.2, slopes: { kind: 'membrane', color: '#b9ab97' }, ends: { kind: 'plaster', color: '#a0927f' } },
    } as HouseDoc['roofs'][string]
    const source = settings.pair.startsWith('wall') ? 'w' : settings.pair.startsWith('roof') ? 'r' : 'f'
    const follower = { id: 'F', source, ...settings } as Follower
    expect(read({ ...raw(doc), followers: { F: follower } }).followers).toEqual({ F: follower })
  })

  it('holds a setting past its bounds to them, and takes the default for one missing', () => {
    const file = raw(house())
    ;(file.followers as Raw).F = { id: 'F', pair: 'floor-floor', source: 'f', inset: 99 }
    expect((read(file).followers!.F as { inset: number }).inset).toBe(5)
    ;(file.followers as Raw).F = { id: 'F', pair: 'floor-floor', source: 'f' }
    expect((read(file).followers!.F as { inset: number }).inset).toBe(0)
  })

  it('drops a follower of a pair it does not know, or whose source is gone; its part stays, unlinked', () => {
    const unknown = raw(house())
    ;(unknown.followers as Raw).F = { id: 'F', pair: 'roof-roof', source: 'f' }
    const read1 = read(unknown)
    expect(read1.followers).toBeUndefined()
    expect(read1.floors.g.follower).toBeUndefined()
    expect(read1.floors.g.nodes).toEqual(house().floors.g.nodes)
    const orphan = raw(house())
    delete (orphan.floors as Raw).f
    const read2 = read(orphan)
    expect(read2.followers).toBeUndefined()
    expect(read2.floors.g).toEqual(floor('g', 'up'))
  })

  it('drops a part name that names no follower, or a follower of another kind', () => {
    const file = raw(house())
    ;((file.floors as Raw).f as Raw).follower = 'nobody'
    expect(read(file).floors.f.follower).toBeUndefined()
    const columns = raw(house())
    ;(columns.followers as Raw).F = { id: 'F', pair: 'floor-columns', source: 'f', setIn: 0.15, spacing: 3 }
    expect(read(columns).floors.g.follower).toBeUndefined()
  })

  it('drops a follower that follows itself', () => {
    const file = raw(house())
    ;(file.followers as Raw).F = { id: 'F', pair: 'floor-floor', source: 'g', inset: 0 }
    const doc = read(file)
    expect(doc.followers).toBeUndefined()
    expect(doc.floors.g.follower).toBeUndefined()
  })

  it('moves nothing on opening: a part that is not where its source puts it stays where it is', () => {
    const doc = house()
    doc.floors.g.nodes[2] = { x: 9, z: 9 }
    expect(read(raw(doc)).floors.g.nodes[2]).toEqual({ x: 9, z: 9 })
  })

  it('a file before v30 reads with no followers, whatever it holds', () => {
    const file = { ...raw(house()), version: 29 }
    const doc = read(file)
    expect(doc.followers).toBeUndefined()
    expect(doc.floors.g.follower).toBeUndefined()
  })
})
