// SPEC v57 rules 24 to 26 for furniture and plants: several in one bar, what they are called, their shapes, their colour and More.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { setPartKind } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { FurnitureKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { barThing, nameOfThing, thisThing } from '../bar/barThing'
import { coloursOf } from '../bar/colours'
import { pickChange, thingLook, thingPictures } from '../bar/looks'
import { more } from '../bar/settingsFollow'
import { press } from '../bar/settingsButtons'
import { markup, open } from '../bar/testBar'
import { newFurniture } from './furnitureKinds'

vi.mock('../../hud/controls', async (real) => (await import('../bar/settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('../bar/settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('../bar/settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const steps = () => useHouse.getState().past.length
const toasts = () => useUI.getState().toasts.map(({ message }) => message)

function select(...kinds: FurnitureKind[]): string[] {
  const house = emptyDoc()
  const ids = kinds.map((_, i) => `p${i}`)
  kinds.forEach((kind, i) => void (house.furniture[ids[i]] = newFurniture(kind, { x: i, z: 0 }, 'ground', 0, ids[i])))
  open(house, ...ids.map((id) => ({ kind: 'furniture', id }) as const))
  return ids
}

beforeEach(() => useUI.setState({ toasts: [] }))

describe('what they are called', () => {
  it.each<[FurnitureKind[], string, string]>([
    [['sofa-3'], 'Sofa, 3 seats', 'this sofa, 3 seats'],
    [['wc'], 'WC', 'this WC'],
    [['tv-unit'], 'TV unit', 'this TV unit'],
    [['tree'], 'Tree', 'this tree'],
    [['desk', 'desk'], '2 pieces of furniture', 'these 2 pieces of furniture'],
    [['tree', 'hedge', 'shrub'], '3 plants', 'these 3 plants'],
    [['tree', 'desk'], '2 things', 'these 2 things'],
  ])('%s: %s', (kinds, name, inside) => {
    select(...kinds)
    expect([nameOfThing(doc(), barThing()!), thisThing(doc(), barThing()!)]).toEqual([name, inside])
  })
})

describe('the shapes of several', () => {
  it('are given to each that has them in one step, and one line says how many stay', () => {
    const [desk, shrub, small, tree] = select('desk', 'shrub', 'small-tree', 'tree')
    expect(thingLook(doc(), barThing()!)).toEqual({ value: 'broad', mixed: true })
    const before = steps()
    pickChange(barThing()!, 'palm')
    expect([doc().furniture[small].shape, doc().furniture[tree].shape, doc().furniture[shrub].shape, doc().furniture[desk].shape]).toEqual(['palm', 'palm', undefined, undefined])
    expect(steps()).toBe(before + 1)
    expect(toasts()).toEqual(['2 of 4 stay as they were: that shape is for other plants'])
  })

  it('a tree and a small tree of one shape have one picture', () => {
    select('small-tree', 'tree')
    pickChange(barThing()!, 'conifer')
    expect(thingLook(doc(), barThing()!)).toEqual({ value: 'conifer', mixed: false })
    expect(thingPictures(doc(), barThing()!).map(({ name }) => name)).toContain('Conifer')
  })
})

describe('the colour of several', () => {
  it('is that of the pieces; a plant among them keeps its own', () => {
    const [tree, desk, sofa] = select('tree', 'desk', 'sofa-3')
    const [colour, ...rest] = coloursOf(doc(), barThing()!, {})
    expect(rest).toEqual([])
    const before = steps()
    setPartKind(colour.part, 'metal')
    expect([desk, sofa].map((id) => doc().furniture[id].finish?.kind)).toEqual(['metal', 'metal'])
    expect([doc().furniture[tree].finish, steps()]).toEqual([undefined, before + 1])
  })

  it('there is none for plants alone', () => {
    select('tree', 'hedge')
    expect(coloursOf(doc(), barThing()!, {})).toEqual([])
  })
})

describe('More', () => {
  it('grows each plant anew in one step, and has nothing for a piece', () => {
    const [desk, tree, hedge] = select('desk', 'tree', 'hedge')
    const before = steps()
    press(more(), 'Grow another')
    const seeds = [tree, hedge].map((id) => doc().furniture[id].seed)
    expect(seeds.every((seed) => seed !== undefined) && seeds[0] !== seeds[1]).toBe(true)
    expect([doc().furniture[desk].seed, steps()]).toEqual([undefined, before + 1])
    select('desk')
    expect(markup(more())).not.toContain('Grow another')
  })
})
