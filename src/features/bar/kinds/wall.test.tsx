// v57 (SPEC v57 rules 8, 12, 19 and 21): a wall in the bar: the side one sees, the way to the other, its strip and the wide panel.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { useHouse } from '../../../core/store'
import type { HouseDoc } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { setFacadePreset } from '../../facade/facadeEdit'
import { docWith } from '../../walls/testDocs'
import { useWallSettings } from '../../walls/wallSettings'
import { pressEscape, setMenu, setMore, setWide, takePart, toggleChange, useBar } from '../barStore'
import { barThing } from '../barThing'
import { coloursOf } from '../colours'
import { More } from '../More'
import { SelectionBar } from '../SelectionBar'
import { Strip } from '../Strip'
import { markup, names, open } from '../testBar'
import { WidePanel } from '../WidePanel'
import { wall } from './wall'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))

const SAGE = { kind: 'plaster', color: 'sage' } as const
const doc = () => useHouse.getState().doc
const eye = (x: number, z: number) => ({ x, y: 5, z })
const seenFrom = (x: number, z: number, last?: string) => wall.thing!.sideOf!(doc(), 'w', eye(x, z), last)

function alone(): HouseDoc {
  const house = docWith({ w: [0, 0, 6, 0], v: [0, 20, 6, 20] })
  house.walls.w.finish = { left: SAGE, right: DEFAULT_FINISH.wall() }
  return house
}
const room = () => docWith({ w: [0, 0, 6, 0], e: [6, 0, 6, 4], s: [6, 4, 0, 4], v: [0, 4, 0, 0] })

beforeEach(() => {
  open(alone(), { kind: 'wall', id: 'w' })
  useWallSettings.setState(useWallSettings.getInitialState())
})

describe('the side one sees', () => {
  it('is the one the eye is on, at the nearest point of a curved wall too', () => {
    const [front, back] = [seenFrom(3, 8), seenFrom(3, -8)]
    expect([front, back].sort()).toEqual(['left', 'right'])
    useHouse.getState().commit('Bend', (draft) => void (draft.walls.w.bulge = 0.9))
    expect([seenFrom(3, 12), seenFrom(3, -12)]).toEqual([front, back])
  })

  it('stays as it was while the eye is right over the wall', () => {
    for (const last of ['left', 'right']) expect(seenFrom(3, 0.02, last)).toBe(last)
  })

  it('is the one the bar’s colour is of, and the picker has the other', () => {
    for (const side of ['left', 'right'] as const) {
      const [{ part, sides }] = coloursOf(doc(), barThing()!, { w: side })
      const [seen, other] = [true, false].map((one) => sides!.find((of) => of.seen === one)!.part)
      expect([part, seen, other].map((one) => one.read(doc()))).toEqual([doc().walls.w.finish[side], doc().walls.w.finish[side], doc().walls.w.finish[side === 'left' ? 'right' : 'left']])
      expect(sides!.map(({ label }) => label)).toEqual(['This side', 'Other side'])
    }
    setMenu('wall')
    expect(names(markup(<SelectionBar />))).toEqual(expect.arrayContaining(['This side', 'Other side']))
  })

  it('of a room’s wall has its own names, whichever is seen', () => {
    open(room(), { kind: 'wall', id: 'w' })
    for (const side of ['left', 'right']) expect(coloursOf(doc(), barThing()!, { w: side })[0].sides!.map(({ label }) => label)).toEqual(['Outside', 'Inside'])
  })
})

describe('the wide panel (rule 21)', () => {
  const line = () => /data-wide="(\w+)" aria-label="([^"]*)" aria-expanded="(\w+)"/g
  const lines = () => [...markup(<More />).matchAll(line())].map(([, what, label, open]) => [what, label, open])
  beforeEach(() => {
    setFacadePreset('w', 'left', 'Wave')
    setMore(true)
  })

  it('opens from a line of More for each side, and is named as that line is from either side', () => {
    for (const side of ['left', 'right'] as const) {
      useBar.setState({ sides: { w: side } })
      for (const [what, label] of lines()) {
        setWide(what)
        expect(markup(<WidePanel />)).toContain(`aria-label="${label.split(':')[0]}"`)
      }
    }
    expect(lines().map(([what, label]) => [what, label])).toEqual([
      ['right', 'Pattern, this side: None'],
      ['left', 'Pattern, other side: Wave'],
    ])
  })

  it('has one of its two sections open at a time', () => {
    setWide('left')
    const heads = [...markup(<WidePanel />).matchAll(/pc-section-head" aria-expanded="(\w+)"><span>(\w+)/g)].map(([, open, name]) => [name, open])
    expect(heads).toEqual([
      ['Layout', 'true'],
      ['Rules', 'false'],
    ])
  })

  it('goes with the strip, another selection and Esc, More staying for the first Esc', () => {
    setWide('left')
    toggleChange('wall')
    expect(useBar.getState().wide).toBeNull()
    setWide('left')
    expect(useBar.getState().strip).toBeNull()
    setMore(true)
    setWide('left')
    pressEscape(false)
    expect(useBar.getState()).toMatchObject({ wide: null, more: true })
    setWide('left')
    useUI.getState().setSelection({ kind: 'wall', id: 'v' })
    expect(markup(<WidePanel />)).toBe('')
  })
})

describe('the strip (rules 8 and 12)', () => {
  const shown = () => markup(<Strip />)

  it('New has the three and where the line lies; Change has the two', () => {
    toggleChange('wall')
    expect(names(shown())).toEqual(expect.arrayContaining(['Wall', 'Low wall']))
    expect(names(shown())).not.toContain('Curve')
    expect(names(shown())).not.toContain('Middle')
    takePart('wall')
    expect(names(shown())).toEqual(expect.arrayContaining(['Wall', 'Low wall', 'Curve', 'Middle', 'Left', 'Right']))
  })

  it('Curve says where to begin, and that there is no such place when there is none', () => {
    takePart('wall')
    useWallSettings.setState({ look: 'curve' })
    expect(shown()).toContain('free end: the curve carries on')
    open(room())
    takePart('wall')
    expect(shown()).toContain('No wall here has a free end')
  })
})
