// SPEC v57 rule 9: the next roof takes after what was used last, and the browser keeps it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MANSARD_OVERHANG_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { RoofStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { newRoof } from './room'
import { pickRoof, readRoofHand, ROOF_KEY } from './roofHand'
import { setRoofStyle } from './roofSettings'
import { toolChoices } from './toolChoices'

const { roofStyle, roofPitchDeg, roofPitchDegB, roofSettings, roofDrawSmooth } = useUI.getInitialState()
const FIRST = { roofStyle, roofPitchDeg, roofPitchDegB, roofSettings, roofDrawSmooth }
const SQUARE = { nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }], bulges: [0, 0, 0, 0] }
const RED = { kind: 'clayTile', color: 'terracotta' } as const

/** The next one of that style. */
const next = (style: RoofStyle) => {
  pickRoof(style)
  return newRoof('n', SQUARE, toolChoices())
}
const edit = (change: object) => useHouse.getState().commit('Edit roof', (draft) => void Object.assign(draft.roofs.r, change))
function stands(style: RoofStyle) {
  const doc = emptyDoc()
  doc.roofs.r = { ...newRoof('r', SQUARE, { ...toolChoices(), style }), levelId: doc.levels[0].id }
  useHouse.getState().load(doc)
}

beforeEach(() => {
  useUI.setState({ ...FIRST, activeLevelId: 'ground' })
  stands('gable')
})

describe('what counts as used', () => {
  it('the slopes, the height over the walls and the thickness given by hand', () => {
    edit({ pitchDeg: 50, pitchDegB: 20, baseOffset: 0.3 })
    expect(next('gable')).toMatchObject({ pitchDeg: 50, pitchDegB: 20, baseOffset: 0.3 })
    stands('flat')
    edit({ slabThickness: 0.35 })
    expect(next('flat').slabThickness).toBe(0.35)
  })

  it('an overhang: that of the edge that was pulled, for every edge of the next', () => {
    edit({ overhangs: [0.3, 0.3, 0.9, 0.3] })
    expect(next('gable').overhangs).toEqual([0.9, 0.9, 0.9, 0.9])
    // A mansard holds it to its own cap.
    expect(next('mansard').overhangs).toEqual(Array(4).fill(MANSARD_OVERHANG_MAX))
  })

  it('an overhang smaller than a mansard may have, for that one as for every other', () => {
    edit({ overhangs: [0.3, 0.05, 0.3, 0.3] })
    for (const style of ['mansard', 'flat', 'gable', 'hip', 'shed', 'butterfly'] as const) expect(next(style).overhangs, style).toEqual([0.05, 0.05, 0.05, 0.05])
  })

  it('what it wears, a flat roof apart from a pitched one', () => {
    edit({ slopes: RED })
    expect([next('hip').slopes, next('flat').slopes]).toEqual([RED, DEFAULT_FINISH.slopes(true)])
  })

  it('round corners, of a flat one with all of them round', () => {
    stands('flat')
    edit({ smooth: [true, false, true, true] })
    expect(useUI.getState().roofDrawSmooth).toBe(false)
    edit({ smooth: [true, true, true, true] })
    expect(useUI.getState().roofDrawSmooth).toBe(true)
    edit({ smooth: undefined })
    expect(useUI.getState().roofDrawSmooth).toBe(false)
  })

  it('not a mirror, which only changes the places of the slopes and overhangs that a roof has', () => {
    edit({ pitchDeg: 50, pitchDegB: 20, overhangs: [0.3, 0.9, 0.3, 0.5] })
    const before = next('gable')
    edit({ pitchDeg: 20, pitchDegB: 50, overhangs: [0.5, 0.3, 0.9, 0.3] })
    expect(next('gable')).toEqual(before)
  })

  it('neither a style given to one that stands nor what comes with it, nor the slopes of a mansard', () => {
    setRoofStyle('r', 'mansard')
    expect(useHouse.getState().doc.roofs.r.style).toBe('mansard')
    edit({ pitchDeg: 72 })
    expect(useUI.getState()).toMatchObject(FIRST)
  })
})

describe('what the browser keeps', () => {
  it('is written when one of them changes', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, getItem: () => null })
    pickRoof('hip')
    expect(setItem).toHaveBeenCalledExactlyOnceWith(ROOF_KEY, JSON.stringify({ ...FIRST, roofStyle: 'hip' }))
    useUI.getState().setFloorMaterial('tile')
    expect(setItem).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })

  it('reads each field by itself, and none that says nothing sensible', () => {
    const kept = { roofStyle: 'shed', roofPitchDeg: 20, roofPitchDegB: 25, roofSettings: { overhang: 0.7, baseOffset: -0.1, slabThickness: 0.3, finishes: { pitched: { slopes: RED, ends: DEFAULT_FINISH.ends(false) } } }, roofDrawSmooth: true }
    expect(readRoofHand(JSON.stringify(kept))).toEqual(kept)
    const bad = { roofStyle: 'dome', roofPitchDeg: 400, roofPitchDegB: '30', roofSettings: { overhang: -1, baseOffset: null, slabThickness: 9, finishes: { flat: { slopes: { kind: 'gold' }, ends: 3 } } }, roofDrawSmooth: 1 }
    expect(readRoofHand(JSON.stringify(bad))).toEqual(FIRST)
    for (const text of [null, '', '{', '[]', '"flat"', '7', '{"roofSettings":4}']) expect(readRoofHand(text)).toEqual(FIRST)
  })
})
