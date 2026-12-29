// SPEC v57 rule 9: the next floor takes after what was used last, and the browser keeps it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { FLOOR_PICTURES } from '../bar/partPictures'
import { FLOOR_KEY, floorLookOf, pickFloor, readFloorSettings } from './floorSettings'

const settings = () => useUI.getState().floorSettings
const FIRST = useUI.getInitialState().floorSettings
const AT_FIRST = { look: 'oak', ...FIRST, smooth: false }
const PAINT = { kind: 'plaster', color: 'forest' } as const
const edit = (change: object) => useHouse.getState().commit('Edit floor', (draft) => void Object.assign(draft.floors.f, change))

beforeEach(() => {
  const doc = emptyDoc()
  doc.floors.f = { id: 'f', levelId: doc.levels[0].id, nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 3 }], finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: doc.levels[0].id, floorSettings: FIRST, floorDrawSmooth: false })
  pickFloor('oak')
})

it('every picture says which one it is once it is taken', () => {
  for (const { look } of FLOOR_PICTURES) {
    pickFloor(look)
    expect(floorLookOf(useUI.getState())).toBe(look)
  }
})

describe('what counts as used', () => {
  it('a height, sides and round corners given by hand, not its finish', () => {
    edit({ height: 0.45, sideFinish: PAINT, finish: DEFAULT_FINISH.floor('tile') })
    expect([settings(), useUI.getState().floorMaterial]).toEqual([{ height: 0.45, sideFinish: PAINT }, 'oak'])
    edit({ smooth: [true, true, true] })
    expect(useUI.getState().floorDrawSmooth).toBe(true)
    // One of them sharp again says nothing of the next.
    edit({ smooth: [true, false, true] })
    expect(useUI.getState().floorDrawSmooth).toBe(true)
    edit({ smooth: undefined })
    expect(useUI.getState().floorDrawSmooth).toBe(false)
  })

  it('nothing of a ground, which is Garden\'s', () => {
    edit({ finish: DEFAULT_FINISH.floor('lawn') })
    edit({ height: -0.3, sideFinish: PAINT, smooth: [true, true, true] })
    expect([settings(), useUI.getState().floorDrawSmooth]).toEqual([FIRST, false])
  })

  it('not another house', () => {
    const other = structuredClone(useHouse.getState().doc)
    other.floors.f.height = 0.6
    useHouse.getState().load(other)
    expect(settings()).toEqual(FIRST)
  })
})

describe('what the browser keeps', () => {
  it('is written when one of them changes, and not for a ground', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, getItem: () => null })
    pickFloor('opening:round')
    expect(setItem).toHaveBeenLastCalledWith(FLOOR_KEY, JSON.stringify({ ...AT_FIRST, look: 'opening:round' }))
    pickFloor('tile')
    setItem.mockClear()
    useUI.getState().setFloorMaterial('lawn')
    expect(setItem).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('reads each field by itself, and none that says nothing sensible', () => {
    const kept = { look: 'glass', height: -0.4, sideFinish: { kind: 'brick', color: '#123456' }, smooth: true }
    expect(readFloorSettings(JSON.stringify(kept))).toEqual(kept)
    expect(readFloorSettings(JSON.stringify({ look: 'lawn', height: 99, sideFinish: { kind: 'gold' }, smooth: 1 }))).toEqual(AT_FIRST)
    for (const bad of [null, '', '{', '[]', '"oak"', '7']) expect(readFloorSettings(bad)).toEqual(AT_FIRST)
  })
})
