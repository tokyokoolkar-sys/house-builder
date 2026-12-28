// v55 (SPEC v55 rules 15, 16 and 42): a railing's look in one word, and what choosing another changes.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { STYLE_COLOURS, styledRailing } from '../../core/stairStyles'
import type { Railing } from '../../core/types'
import { kindOfLook, lookOf, RAILING_LOOKS, withLook } from './railingLook'
import { railingMax } from './railingKinds'
import { railingOf } from './railingPlace'

const plain = (more: Partial<Railing> = {}): Railing => ({ ...railingOf('r', 'ground', [{ x: 0, z: 0 }, { x: 3, z: 0 }], 'bars', 0), ...more })

describe('withLook', () => {
  it('is read back as the look that was given, for every look from every other', () => {
    for (const from of RAILING_LOOKS)
      for (const to of RAILING_LOOKS) {
        const next = withLook(withLook(plain(), from), to)
        expect(lookOf(next), `${from} to ${to}`).toBe(to)
        expect(next.kind).toBe(kindOfLook(to))
        expect(next.height).toBeLessThanOrEqual(railingMax(next.kind))
      }
  })

  it('gives a style the record styledRailing does', () => {
    expect(withLook(plain(), 'glass')).toEqual(styledRailing(plain(), 'glass'))
  })

  it('leaves nothing of a style behind, and keeps a colour chosen by hand', () => {
    const green: Railing['finish'] = { kind: 'painted', color: '#335544' }
    expect(withLook(withLook(plain(), 'classic'), 'plain-bars')).toEqual(plain())
    expect(withLook(withLook(plain({ finish: green }), 'classic'), 'plain-picket').finish).toEqual(green)
    expect(withLook(withLook(plain(), 'classic'), 'plain-picket').finish).toEqual(DEFAULT_FINISH.steel())
    expect(withLook(plain(), 'steelWood').rail).toEqual(STYLE_COLOURS.steelWood.wood.trim)
  })

  it('gives a screen its pattern and takes the texture off it, and keeps the pattern it has', () => {
    const slats = withLook(plain(), 'plain-screen').facade
    expect(slats?.kind).toBe('pattern')
    const own = withLook(plain({ facade: slats && { ...slats } }), 'plain-screen')
    expect(own.facade).toEqual(slats)
  })

  it('is the railing itself when it has that look already', () => {
    const railing = withLook(plain(), 'plaster')
    expect(withLook(railing, 'plaster')).toBe(railing)
  })
})
