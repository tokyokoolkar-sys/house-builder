// v38 (save v23): a wall face's place in a wrap round corners (SPEC v38 rule 12).
import { describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { defaultPattern } from './facadePattern'
import { docText, parseDoc } from './save'
import type { Facade, HouseDoc } from './types'
import { docWith } from '../features/walls/testDocs'

type Raw = Record<string, unknown>
type Things = Record<string, Record<string, unknown>>

const raw = (doc: HouseDoc): Raw => JSON.parse(docText(doc)) as Raw
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}
const finish = { kind: 'painted' as const, color: 'chalk' as const }
const layer = (over: Partial<Facade> = {}): Facade => ({ kind: 'pattern', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern: defaultPattern(), ...over })

/** An L of two walls, both left faces one wrap. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 3] })
  doc.walls.w.facade = { left: layer({ wrap: { id: 'wrap-1', at: 0, back: false } }) }
  doc.walls.v.facade = { left: layer({ wrap: { id: 'wrap-1', at: 4.25, back: false } }), right: layer() }
  return doc
}
const wallsOf = (value: Raw) => value.walls as Things
const faceOf = (value: Raw, wall: string, side: 'left' | 'right') => (wallsOf(value)[wall].facade as Record<string, Raw>)[side]

describe('save v23: wraps (SPEC v38 rule 12)', () => {
  it('a new house is version 24, and its wraps round-trip', () => {
    expect(emptyDoc().version).toBe(28)
    const value = raw(house())
    expect(value.version).toBe(28)
    expect(faceOf(value, 'v', 'left').wrap).toEqual({ id: 'wrap-1', at: 4.25, back: false })
    const back = read(value)
    expect(back.walls.w.facade?.left?.wrap).toEqual({ id: 'wrap-1', at: 0, back: false })
    expect(back.walls.v.facade?.left?.wrap).toEqual({ id: 'wrap-1', at: 4.25, back: false })
    expect(back.walls.v.facade?.right).not.toHaveProperty('wrap')
    expect(raw(back)).toEqual(value)
    // v39: a file written as version 23 keeps its wraps too.
    const v23 = read({ ...value, version: 23 })
    expect(v23.walls.v.facade?.left?.wrap).toEqual({ id: 'wrap-1', at: 4.25, back: false })
    expect(raw(v23)).toEqual(value)
  })

  it('a v22 file loads unchanged: a wrap in it is not read', () => {
    const value = raw(house())
    const v22 = { ...value, version: 22 }
    const back = read(v22)
    expect(back.version).toBe(28)
    expect(back.walls.w.facade?.left).not.toHaveProperty('wrap')
    expect(back.walls.v.facade?.left).not.toHaveProperty('wrap')
    // Everything else as it was.
    const without = structuredClone(value)
    for (const id of ['w', 'v']) delete (faceOf(without, id, 'left') as Raw).wrap
    expect(raw(back)).toEqual(without)
  })

  it('a wrap that does not read is dropped and the face keeps its pattern', () => {
    const bad: unknown[] = [
      null,
      'wrap-1',
      [],
      { id: '', at: 0, back: false },
      { id: 'x'.repeat(65), at: 0, back: false },
      { id: 7, at: 0, back: false },
      { id: 'w', at: 'zero', back: false },
      { id: 'w', at: null, back: false },
      { id: 'w', at: 0, back: 'no' },
      { id: 'w', back: false },
    ]
    for (const wrap of bad) {
      const value = raw(house())
      ;(faceOf(value, 'w', 'left') as Raw).wrap = wrap
      const back = read(value)
      expect(back.walls.w.facade?.left?.kind, JSON.stringify(wrap)).toBe('pattern')
      expect(back.walls.w.facade?.left, JSON.stringify(wrap)).not.toHaveProperty('wrap')
      expect(back.walls.v.facade?.left?.wrap).toEqual({ id: 'wrap-1', at: 4.25, back: false })
    }
    const longest = raw(house())
    ;(faceOf(longest, 'w', 'left') as Raw).wrap = { id: 'x'.repeat(64), at: -12.5, back: true }
    expect(read(longest).walls.w.facade?.left?.wrap).toEqual({ id: 'x'.repeat(64), at: -12.5, back: true })
  })

  it('only a wall’s pattern face holds a wrap: an older kind and a screen drop it', () => {
    const value = raw(house())
    const louvre = faceOf(value, 'v', 'right') as Raw
    Object.assign(louvre, { kind: 'louvreV', wrap: { id: 'wrap-1', at: 0, back: false } })
    delete louvre.pattern
    const doc = emptyDoc()
    doc.railings.s = { id: 's', levelId: doc.levels[0].id, nodes: [{ x: 0, z: 5 }, { x: 3, z: 5 }], kind: 'screen', height: 2, finish, facade: layer() } as HouseDoc['railings'][string]
    const withScreen = { ...value, railings: raw(doc).railings as Things }
    ;((withScreen.railings as Things).s.facade as Raw).wrap = { id: 'wrap-1', at: 0, back: false }
    const back = read(withScreen)
    expect(back.walls.v.facade?.right).not.toHaveProperty('wrap')
    expect(back.railings.s.facade).not.toHaveProperty('wrap')
    // Nor is one written from a screen's layer.
    const screen = read(withScreen)
    screen.railings.s.facade = { ...screen.railings.s.facade!, wrap: { id: 'q', at: 0, back: false } }
    expect(docText(screen)).not.toContain('"wrap":{"id":"q"')
  })
})
