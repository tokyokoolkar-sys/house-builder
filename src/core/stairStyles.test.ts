// v55 (SPEC v55 rules 15 and 16): what a style changes in a stair's, a void's and a placed railing's record.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from './finishes'
import { STYLE_COLOURS, styledRailing, styledStair, styledVoid } from './stairStyles'
import type { Railing, Stair, TrimFinish, Void } from './types'

const stair: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
const railing: Railing = { id: 'r', levelId: 'ground', nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'picket', height: 1.8, finish: DEFAULT_FINISH.steel() }
const shape: Void = { id: 'v', levelId: 'ground', nodes: [], railing: true, railingFinish: DEFAULT_FINISH.steel() }
const red: TrimFinish = { kind: 'painted', color: '#aa2222' }

describe('styles', () => {
  it('a new part takes both colours of the style, and is the record it was once back to Plain', () => {
    expect(styledStair(stair, 'steelWood')).toEqual({ ...stair, style: 'steelWood', frame: { kind: 'painted', color: '#484c50' } })
    expect(styledStair(styledStair(styledStair(stair, 'steelWood'), 'plaster'), undefined)).toEqual(stair)
    expect(styledVoid(styledVoid(shape, 'glass'), undefined)).toEqual(shape)
    expect(styledVoid(shape, 'glass')).toMatchObject({ railingStyle: 'glass', railingFinish: STYLE_COLOURS.glass.frame, railingRail: STYLE_COLOURS.glass.wood.trim })
  })

  it('a colour a hand chose stays, one it did not follows the style', () => {
    const picked = { ...styledStair(stair, 'classic'), frame: red, picked: { frame: true as const } }
    expect(styledStair(picked, 'plaster')).toMatchObject({ style: 'plaster', frame: red, picked: { frame: true }, finish: DEFAULT_FINISH.stair() })
    const blind = { ...picked, picked: undefined }
    expect(styledStair(blind, 'plaster').frame).toEqual(STYLE_COLOURS.plaster.frame)
  })

  it("a Plain part's colour counts as chosen when it is not the one new parts get", () => {
    const concrete = { ...stair, finish: { kind: 'concrete' as const, color: '#c8bfae' as const } }
    const styled = styledStair(concrete, 'classic')
    expect(styled).toMatchObject({ finish: concrete.finish, picked: { wood: true } })
    expect(styledStair(styled, undefined)).toEqual(concrete)
    // A railing's one colour is its frame.
    expect(styledRailing({ ...railing, finish: red }, 'classic')).toMatchObject({ finish: red, rail: STYLE_COLOURS.classic.wood.trim, picked: { frame: true } })
    expect(styledVoid({ ...shape, railingFinish: red }, 'classic')).toMatchObject({ railingFinish: red, railingPicked: { frame: true } })
  })

  // In the finish picker one can choose a second colour; Plain has no use for it and must not forget it either.
  it('a second colour a hand chose is kept through Plain, unused, and the rest of the record is as before', () => {
    const chosen = { ...styledStair(stair, 'classic'), frame: red, picked: { frame: true as const } }
    expect(styledStair(chosen, undefined)).toEqual({ ...stair, frame: red, picked: { frame: true } })
    expect(styledStair(styledStair(chosen, undefined), 'classic')).toEqual(chosen)
    const both = { ...chosen, finish: { kind: 'wood' as const, color: '#112233' as const }, picked: { wood: true as const, frame: true as const } }
    expect(styledStair(both, undefined)).toEqual({ ...stair, finish: both.finish, frame: red, picked: { frame: true } })
    expect(styledStair(styledStair(both, undefined), 'classic')).toEqual(both)

    const rail = { ...styledRailing(railing, 'classic'), rail: red, picked: { wood: true as const } }
    const plain = styledRailing(rail, undefined)
    expect(plain).toEqual({ ...railing, kind: 'bars', height: 1.5, rail: red, picked: { wood: true } })
    expect(styledRailing(plain, 'glass')).toMatchObject({ rail: red, finish: STYLE_COLOURS.glass.frame, picked: { wood: true } })

    const hole = { ...styledVoid(shape, 'classic'), railingRail: red, railingPicked: { wood: true as const } }
    expect(styledVoid(hole, undefined)).toEqual({ ...shape, railingRail: red, railingPicked: { wood: true } })
    expect(styledVoid(styledVoid(hole, undefined), 'classic')).toEqual(hole)
  })

  it('a second colour that says no hand chose it is not taken along', () => {
    expect(styledStair({ ...stair, frame: red }, 'classic').frame).toEqual(STYLE_COLOURS.classic.frame)
  })

  it("a placed railing takes the nearest kind, its height held to that kind's", () => {
    const kinds = (['classic', 'steelWood', 'glass', 'plaster'] as const).map((style) => styledRailing(railing, style).kind)
    expect(kinds).toEqual(['bars', 'bars', 'glass', 'solid'])
    expect(styledRailing(railing, 'classic').height).toBe(1.5)
    expect(styledRailing({ ...railing, kind: 'glass', height: 1.05 }, 'classic').height).toBe(1.05)
    const back = styledRailing(styledRailing(railing, 'glass'), undefined)
    expect(back).toEqual({ ...railing, kind: 'glass', height: 1.5 })
  })
})
