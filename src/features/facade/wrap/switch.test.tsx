// v38 (SPEC v38 rules 15, 16, 21, 22 and 23): the "Wrap round corners" switch, and the writers that keep a wrap.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../../core/store'
import type { HouseDoc } from '../../../core/types'
import { docWith, type Ends } from '../../walls/testDocs'
import { FacadeHintLines, PatternCard } from '../card/PatternCard'
import { setFacadeKind, setFacadePreset } from '../facadeEdit'
import { unwrapFace, wrapFace, wrapPlan } from './switch'
import { brick, patternLayer, wrapped, wrapsOf } from './wrapTestKit'
import { wrapLayout } from './wrapLayout'

const U: Record<string, Ends> = { u1: [0, 0, 0, 3], u2: [0, 3, 4, 3], u3: [4, 3, 4, 0] }
const BOX: Record<string, Ends> = { w1: [0, 0, 4, 0], w2: [4, 0, 4, 4], w3: [4, 4, 0, 4], w4: [0, 4, 0, 0] }
const doc = () => useHouse.getState().doc
const past = () => useHouse.getState().past.length
const load = (house: HouseDoc) => useHouse.getState().load(house)
/** A house with a pattern on the given faces, none wrapped. */
function patterned(ends: Record<string, Ends>, side: 'left' | 'right', pattern = brick()): HouseDoc {
  const house = docWith(ends)
  for (const wall of Object.values(house.walls)) wall.facade = { [side]: patternLayer(structuredClone(pattern)) }
  return house
}
/** Each face's at as the layout lays it, by wall id. */
const laidAts = (id: string) => Object.fromEntries(wrapLayout(doc(), id)!.faces.map((f) => [f.face.wallId, f.at]))

function markup(element: ReactElement): string {
  const first = useHouse.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useHouse.getState())
  try {
    return renderToStaticMarkup(element)
  } finally {
    Object.assign(first, saved)
  }
}

beforeEach(() => load(docWith({})))

describe('turning the switch on (rules 15 and 22)', () => {
  it('every face of the chain takes this face’s pattern and the wrap, the face at 0, in one undo step', () => {
    const house = patterned(U, 'right')
    house.walls.u1.facade = {}
    house.walls.u3.facade = { right: { ...patternLayer(), kind: 'louvreV', pattern: undefined } }
    load(house)
    const own = doc().walls.u2.facade!.right!
    expect(wrapFace('u2', 'right')).toBe(true)
    expect(past()).toBe(1)
    const wraps = wrapsOf(doc())
    expect(Object.keys(wraps).sort()).toEqual(['u1:right', 'u2:right', 'u3:right'])
    expect(new Set(Object.values(wraps).map((w) => w.id)).size).toBe(1)
    expect(wraps['u2:right'].at).toBe(0)
    expect(wraps['u1:right'].at).toBeLessThan(0)
    for (const id of ['u1', 'u2', 'u3']) {
      expect({ ...doc().walls[id].facade!.right!, wrap: undefined }, id).toEqual({ ...own, wrap: undefined })
    }
    expect(laidAts(wraps['u2:right'].id)).toEqual({ u1: wraps['u1:right'].at, u2: 0, u3: wraps['u3:right'].at })
    useHouse.getState().undo()
    expect(wrapsOf(doc())).toEqual({})
  })

  it('a ring wraps all round, its seam at the switched wall’s start', () => {
    load(patterned(BOX, 'left'))
    wrapFace('w2', 'left')
    const wraps = wrapsOf(doc())
    expect(wraps['w2:left'].at).toBe(0)
    for (const key of ['w3:left', 'w4:left', 'w1:left']) expect(wraps[key].at).toBeGreaterThan(0)
    expect(wrapLayout(doc(), wraps['w2:left'].id)!.closed).toBe(true)
  })

  it('a face that meets no wall end to end, holds no pattern or is wrapped already cannot', () => {
    load(patterned({ w: [0, 0, 4, 0] }, 'left'))
    expect(wrapPlan(doc(), 'w', 'left')).toBeNull()
    expect(wrapFace('w', 'left')).toBe(false)
    expect(past()).toBe(0)
    load(docWith(U))
    expect(wrapPlan(doc(), 'u1', 'left')).toBeNull()
    load(wrapped(docWith(U), 'u1', 'left'))
    expect(wrapPlan(doc(), 'u2', 'left')).toBeNull()
  })

  it('a face beside a wrap joins it: its layer and id, each at following on, the wrap’s faces unmoved', () => {
    const house = wrapped(docWith({ a: [0, 0, 4, 0], b: [4, 0, 4, 3] }), 'a', 'left', brick({ offsetX: 0.11 }))
    load(house)
    const before = wrapsOf(doc())
    useHouse.getState().commit('Wall', (draft) => {
      draft.walls.c = { ...draft.walls.b, id: 'c', a: { x: 4, z: 3 }, b: { x: 0, z: 3 }, facade: { left: patternLayer(brick({ offsetX: 0.4 })) } }
    })
    expect(wrapFace('c', 'left')).toBe(true)
    const after = wrapsOf(doc())
    expect(after['a:left']).toEqual(before['a:left'])
    expect(after['b:left']).toEqual(before['b:left'])
    expect(after['c:left'].id).toBe('w')
    expect(doc().walls.c.facade!.left!.pattern!.offsetX).toBe(0.11)
    expect(laidAts('w')).toEqual({ a: after['a:left'].at, b: after['b:left'].at, c: after['c:left'].at })
  })

  it('joins a wrap that runs the other way along the joining wall', () => {
    load(wrapped(docWith({ a: [0, 0, 4, 0], b: [4, 0, 4, 3] }), 'a', 'left'))
    const before = wrapsOf(doc())
    // c drawn toward b's end: the wrap runs on along it b → a, its right side.
    useHouse.getState().commit('Wall', (draft) => {
      draft.walls.c = { ...draft.walls.b, id: 'c', a: { x: 8, z: 3 }, b: { x: 4, z: 3 }, facade: { right: patternLayer() } }
    })
    expect(wrapFace('c', 'right')).toBe(true)
    const after = wrapsOf(doc())
    expect(after['c:right']).toMatchObject({ id: 'w', back: true })
    expect(after['b:left']).toEqual(before['b:left'])
    expect(after['c:right'].at).toBeGreaterThan(before['b:left'].at)
  })
})

describe('turning the switch off (rules 15 and 21)', () => {
  it('every face keeps the pattern from its own start, in one undo step', () => {
    const band = { x0: 3, x1: 6, y0: 0, y1: 2 }
    load(wrapped(docWith(U), 'u1', 'right', brick({ band })))
    const ats = wrapsOf(doc())
    expect(unwrapFace('u2', 'right')).toBe(true)
    expect(past()).toBe(1)
    expect(wrapsOf(doc())).toEqual({})
    expect(doc().walls.u2.facade!.right!.pattern!.band).toEqual({ ...band, x0: expect.closeTo(3 - ats['u2:right'].at, 9), x1: expect.closeTo(6 - ats['u2:right'].at, 9) })
    expect(unwrapFace('u2', 'right')).toBe(false)
  })
})

describe('writers keep a wrap (rules 16 and 23)', () => {
  it('a preset picked on a wrapped face stays wrapped and goes to every face', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    const before = wrapsOf(doc())
    setFacadePreset('u3', 'right', 'Wave')
    // The preset's own gap moves the cells' line (rule 20), so the ats after the first follow it.
    const after = wrapsOf(doc())
    expect(Object.keys(after)).toEqual(Object.keys(before))
    for (const key of Object.keys(before)) expect(after[key], key).toMatchObject({ id: before[key].id, back: before[key].back })
    expect(after['u1:right'].at).toBe(before['u1:right'].at)
    const patterns = ['u1', 'u2', 'u3'].map((id) => JSON.stringify(doc().walls[id].facade!.right!.pattern))
    expect(new Set(patterns).size).toBe(1)
    expect(patterns[0]).not.toBe(JSON.stringify(brick()))
  })

  it('None or an older kind on one face takes it out; a face left alone leaves too', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    setFacadeKind('u3', 'right', null)
    expect(Object.keys(wrapsOf(doc())).sort()).toEqual(['u1:right', 'u2:right'])
    setFacadeKind('u1', 'right', 'boards')
    expect(wrapsOf(doc())).toEqual({})
    expect(doc().walls.u2.facade!.right!.kind).toBe('pattern')
  })
})

describe('the card (rule 15)', () => {
  it('offers the switch on a wall face, off by default, greyed where there is no corner', () => {
    load(patterned(U, 'right'))
    const html = markup(<PatternCard host={{ kind: 'wall', wallId: 'u2', side: 'right' }} />)
    expect(html).toContain('Wrap round corners')
    expect(html).not.toMatch(/checked=""[^>]*>Wrap round corners/)
    load(patterned({ w: [0, 0, 4, 0] }, 'left'))
    expect(markup(<PatternCard host={{ kind: 'wall', wallId: 'w', side: 'left' }} />)).toContain('No corner')
  })

  it('a wrapped face counts the wrap’s copies over its faces, and an inside corner says so', () => {
    load(wrapped(docWith(U), 'u1', 'right'))
    const html = markup(<PatternCard host={{ kind: 'wall', wallId: 'u2', side: 'right' }} />)
    expect(html).toContain('checked=""')
    expect(html).toMatch(/copies[^<]* · 3 faces/)
    // U's right faces are its outside, its left its inside.
    expect(markup(<FacadeHintLines host={{ kind: 'wall', wallId: 'u2', side: 'right' }} />)).not.toContain('inside corner')
    load(wrapped(docWith(U), 'u1', 'left'))
    expect(markup(<FacadeHintLines host={{ kind: 'wall', wallId: 'u2', side: 'left' }} />)).toContain('cells meet at an inside corner')
  })
})
