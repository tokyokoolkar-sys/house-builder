// Several shapes at once (SPEC v57 rule 26), and the sizes of an outline at their handles (rule 16).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SHAPE_SIZE_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FreeShape, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, heldNumbers, numberOf, sideView } from '../../scene/arrowTestKit'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { circleOutline } from './knife/outline'
import { flatRoof, floor, HOOK, knifed, lot, on, p, PLATE } from './knife/testFloors'
import { shapeCorners } from './geometry'
import { useShapeDrag } from './shapeDrag'
import { newShape } from './shapeRules'
import { ShapesLayer } from './ShapesLayer'
import { wallPresetShape } from './wallSnap'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | null = null
const doc = () => useHouse.getState().doc
const own = (id: string) => doc().shapes[id]
const history = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const there = (name: string) => arrowCentre(rig!, name) !== undefined

async function open(house: HouseDoc, ...ids: string[]) {
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', editing: false, viewing: null, cutaway: 'up', activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(ids.map((id) => ({ kind: 'shape', id })))
  rig = await mountScene(<ShapesLayer />)
  sideView(rig, [0, 1, 0])
}
const shapes = (...all: FreeShape[]): HouseDoc => {
  const made = emptyDoc()
  for (const one of all) made.shapes[one.id] = one
  return made
}
const at = (id: string, x: number, patch: Partial<FreeShape> = {}): FreeShape => ({ ...newShape(id, 'ground', 'box', 'solid', p(x, 0)), ...patch })

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  useShapeDrag.setState({ drag: null })
  vi.unstubAllGlobals()
})

describe('the handles on the last of several', () => {
  it('dragged, all grow by as much, each from its own, in one step; the others are drawn so meanwhile', async () => {
    await open(shapes(at('a', -3, { size: { x: 1, y: 2, z: 1 } }), at('b', 0)), 'a', 'b')
    let drawn: number[] = []
    const stop = useShapeDrag.subscribe(({ drag }) => {
      if (drag) drawn = [...(drag.also ?? []), drag.shape].map(({ size }) => size.y)
    })
    await dragArrow(rig!, 'top', [[0, 3, 0], [0, 0.5, 0]])
    stop()
    expect(drawn).toEqual([2.5, 1.5])
    expect([own('a').size.y, own('b').size.y, history()]).toEqual([2.5, 1.5, ['Resize shape']])
  })

  it('stop for all where the first can go no further', async () => {
    await open(shapes(at('a', -3, { size: { x: 1, y: SHAPE_SIZE_MAX - 0.5, z: 1 } }), at('b', 0)), 'a', 'b')
    await dragArrow(rig!, 'top', [[0, 1, 0], [0, 3, 0]])
    expect([own('a').size.y, own('b').size.y]).toEqual([SHAPE_SIZE_MAX, 1.5])
  })

  it('leave alone what has no such size, and a typed one is given to each that has', async () => {
    await open(shapes(at('ball', -3, { kind: 'sphere' }), at('a', -6), at('b', 0)), 'ball', 'a', 'b')
    await act(async () => numberOf('top').ask(1.7))
    expect(['ball', 'a', 'b'].map((id) => own(id).size.y)).toEqual([1, 1.7, 1.7])
    expect([history(), toasts()]).toEqual([['Resize shape'], []])
  })

  it('lift all, each from where it is', async () => {
    await open(shapes(at('a', -3, { lift: 1 }), at('b', 0)), 'a', 'b')
    await dragArrow(rig!, 'lift', [[0, 2, 0], [0, 1.5, 0]])
    expect([own('a').lift, own('b').lift, history()]).toEqual([2.5, 1.5, ['Edit shape']])
    await act(async () => numberOf('lift').ask(0.5))
    expect([own('a').lift, own('b').lift]).toEqual([0.5, 0.5])
  })

  it('have no ring to turn by, which the group has', async () => {
    await open(shapes(at('a', -3), at('b', 0)), 'a', 'b')
    expect(rig!.find((o): o is typeof o => o.name.startsWith('ring:'))).toHaveLength(0)
  })
})

/** On a wall a niche and a shelf; on a floor a rectangle, a circle and a hook. */
function drawn(): HouseDoc {
  const made = lot([floor('f', PLATE, { height: 0.4 })], [flatRoof('r', PLATE)])
  made.walls = docWith({ w: [-3, 5, 3, 5] }).walls
  const F = on({ kind: 'floor', id: 'f' })
  made.shapes.rect = knifed(made, F, [p(2.25, 1.5), p(3.75, 1.5), p(3.75, 2.5), p(2.25, 2.5)], { mode: 'solid', depth: 0.3 }, 'rect')
  made.shapes.round = knifed(made, F, circleOutline(p(5, 2), 0.4), { mode: 'solid', depth: 0.2 }, 'round')
  made.shapes.hook = knifed(made, F, HOOK, { mode: 'solid', depth: 0.2 }, 'hook')
  made.shapes.niche = wallPresetShape(made, { wallId: 'w', along: 2, y: 1, side: 'left' } as never, 'niche', 'niche')!
  made.shapes.shelf = wallPresetShape(made, { wallId: 'w', along: 4, y: 1, side: 'left' } as never, 'shelf', 'shelf')!
  made.shapes.box = { ...newShape('box', 'ground', 'box', 'cut', p(0, 5)), attach: { wallId: 'w', offset: 3, side: 'left' } }
  return made
}

describe('the sizes of an outline', () => {
  it('are at the shape for a rectangle and a circle; any other outline has its depth alone', async () => {
    const names = ['wide', 'high', 'across', 'push', 'top', 'side:x+']
    for (const [id, have] of Object.entries({ rect: ['wide', 'high', 'push'], round: ['across', 'push'], hook: ['push'], box: ['wide', 'top'] })) {
      await open(drawn(), id)
      expect([id, names.filter(there)]).toEqual([id, have])
      await rig!.unmount()
      rig = null
    }
  })

  it('stand at its edges, on the face it was drawn on', async () => {
    await open(drawn(), 'rect')
    const [x, y, z] = arrowCentre(rig!, 'wide')!
    expect(x).toBeGreaterThan(0.75)
    expect([y, z].map((one) => Math.round(one * 100) / 100 + 0)).toEqual([0.4, 0])
  })

  it('pulled, a rectangle on a floor grows about its middle', async () => {
    await open(drawn(), 'rect')
    const middle = shapeCorners(doc(), own('rect')).reduce((sum, corner) => sum + corner.x / 8, 0)
    await dragArrow(rig!, 'wide', [[3, 0, 0], [0.25, 0, 0]])
    expect(own('rect').size.x).toBeCloseTo(2, 6)
    expect(shapeCorners(doc(), own('rect')).reduce((sum, corner) => sum + corner.x / 8, 0)).toBeCloseTo(middle, 6)
    expect([numberOf('wide').reads(), numberOf('high').reads()]).toEqual(['2.00 m', '1.00 m'])
  })

  it('no further than its face has room, which it says once', async () => {
    await open(drawn(), 'rect')
    await act(async () => numberOf('wide').ask(9))
    expect([own('rect').size.x, toasts()]).toEqual([1.5, ["That size doesn't fit there"]])
  })

  it('typed for a circle and for a niche, whose foot stays', async () => {
    await open(drawn(), 'round')
    await act(async () => numberOf('across').ask(0.6))
    expect([own('round').size.x, own('round').size.y]).toEqual([0.6, 0.6])
    await rig!.unmount()
    await open(drawn(), 'niche')
    const { lift } = own('niche')
    await act(async () => numberOf('high').ask(1))
    expect([own('niche').size.y, own('niche').lift]).toEqual([1, lift])
  })

  it('a box on a wall keeps its middle there', async () => {
    await open(drawn(), 'box')
    await act(async () => numberOf('wide').ask(2))
    await act(async () => numberOf('deep').ask(0.5))
    expect(own('box')).toMatchObject({ size: { x: 2, y: 1, z: 0.5 }, attach: { offset: 3 } })
  })
})

describe('how deep it is', () => {
  it('pushed, all go by as much, each from its own', async () => {
    await open(drawn(), 'round', 'rect')
    await act(async () => numberOf('push').ask(0.5))
    expect([own('rect').size.z, own('round').size.z]).toEqual([0.5, 0.5])
    expect(history()).toEqual(['Edit shape'])
  })

  it('typed, a solid goes further out than its arrow, as its card had it', async () => {
    await open(drawn(), 'rect')
    await act(async () => numberOf('push').ask(3))
    expect([own('rect').size.z, own('rect').mode]).toEqual([3, 'solid'])
    expect(heldNumbers()).toEqual([])
  })
})
