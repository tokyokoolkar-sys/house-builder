// SPEC v57 rule 17: Edit mode has no button of its own; what it shows of the selected thing has one in the thing's bar, and Tab does the same.
import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { flatRoof, p, PLATE } from '../shapes/knife/testFloors'
import { newShape } from '../shapes/shapeRules'
import { SelectionBar } from './SelectionBar'
import { shown } from './settingsButtons'
import { madeBy } from './settingsFollow'
import { POINTS_FOLLOW } from './kinds/floor'
import { barHouse, followedHouse, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const LEAVE = 'Edit mode · Tab to leave'
const bar = () => shown(createElement(SelectionBar))
const button = (name: string) => new RegExp(`<button[^>]*>${name}</button>`).exec(bar().html())?.[0]
const lit = (name: string) => button(name)?.includes('aria-pressed="true"')

function roofed(): HouseDoc {
  const house = barHouse()
  house.roofs.r = flatRoof('r', PLATE)
  return house
}
function shaped(): HouseDoc {
  const house = barHouse()
  house.shapes.k = newShape('k', house.levels[0].id, 'box', 'solid', p(9, 9))
  return house
}

const ONE: [what: string, name: string, house: HouseDoc, of: Selection][] = [
  ['an opening in a floor', 'Points', barHouse(), { kind: 'void', id: 'v' }],
  ['a drawn floor', 'Points', followedHouse(), { kind: 'floor', id: 'f' }],
  ['a roof', 'Points', roofed(), { kind: 'roof', id: 'r' }],
  ['a shape', 'Tilt', shaped(), { kind: 'shape', id: 'k' }],
]

describe.each(ONE)('%s', (_what, name, house, of) => {
  beforeEach(() => open(structuredClone(house), of))

  it('has the button, which turns Edit mode on and off and is lit by it', () => {
    expect(lit(name)).toBe(false)
    bar().press(name)
    expect([useUI.getState().editing, lit(name)]).toEqual([true, true])
    bar().press(name)
    expect([useUI.getState().editing, lit(name)]).toEqual([false, false])
  })

  it('is lit by Tab too, and the line under the bar leaves the saying to it', () => {
    useUI.getState().setEditing(true)
    expect(lit(name)).toBe(true)
    expect(bar().html()).not.toContain(LEAVE)
  })
})

it('of several there is none, for Edit mode shows nothing of them', () => {
  const house = barHouse()
  house.voids.w = { ...house.voids.v, id: 'w' }
  open(house, { kind: 'void', id: 'v' }, { kind: 'void', id: 'w' })
  useUI.getState().setEditing(true)
  expect(button('Points')).toBeUndefined()
  expect(bar().html()).toContain(LEAVE)
})

it('one that follows another part has none to show: its button is grey and says why, and the line how to leave Edit mode', () => {
  const house = followedHouse()
  house.levels.push({ id: 'higher', height: 3 })
  const made = madeBy(house, 'floor-floor', 'f')
  open(made, { kind: 'floor', id: Object.keys(made.floors).at(-1)! })
  useUI.getState().setEditing(true)
  expect(button('Points')).toContain('disabled')
  expect(button('Points')).toContain(`title="${POINTS_FOLLOW}"`)
  expect(lit('Points')).toBe(false)
  expect(bar().html()).toContain(LEAVE)
})

it('a thing that has no such button says how to leave Edit mode', () => {
  open(barHouse(), { kind: 'stair', id: 's' })
  useUI.getState().setEditing(true)
  expect(bar().html()).toContain(LEAVE)
})
