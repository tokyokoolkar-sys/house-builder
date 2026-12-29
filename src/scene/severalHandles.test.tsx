// v57 (SPEC v57 rule 26): the handles of several of one kind stand on the one selected last and change all of them: a drag by as much for
// each, as far as the first that can go no further; a typed one is given to each. Walls, columns, stairs, railings and repeats; doors and
// windows are looked at in openings/OpeningArrows.test.
import { act, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../core/doc'
import { DEFAULT_FINISH } from '../core/finishes'
import { wallTop } from '../core/levels'
import { useHouse } from '../core/store'
import type { Column, HouseDoc, Id, Railing, SelectionKind, Stair } from '../core/types'
import { useUI } from '../core/ui'
import { WALL_THICKNESS_MAX, wallSides, wallThickness } from '../core/wallFaces'
import { ColumnsLayer } from '../features/columns/ColumnsLayer'
import { useColumnDrag } from '../features/columns/columnDrag'
import { useRailingEditDraft } from '../features/railings/railingDrag'
import { RailingHandles } from '../features/railings/RailingHandles'
import { railingOf } from '../features/railings/railingPlace'
import { RepeatLayer } from '../features/repeat/RepeatLayer'
import { heldStairs, useStairDrag } from '../features/stairs/stairDrag'
import { StairsLayer } from '../features/stairs/StairsLayer'
import { addOpening, docWith } from '../features/walls/testDocs'
import { mountScene, type Rig, type World } from '../features/walls/testRig'
import { WallArrows } from '../features/walls/WallArrows'
import { arrowCentre, dragArrow, numberOf, sideView } from './arrowTestKit'
import { groundSubscribers } from './groundPointer'
import { commonReach } from './handled'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | null = null
const doc = () => useHouse.getState().doc
const commits = () => useHouse.getState().past.length
const toasts = () => useUI.getState().toasts.map(({ message }) => message)

async function open(house: HouseDoc, kind: SelectionKind, ids: readonly Id[], scene: ReactElement, lookAt?: World) {
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', editing: false, viewing: null, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(ids.map((id) => ({ kind, id }) as never))
  rig = await mountScene(scene)
  sideView(rig, lookAt)
  await rig.frame()
}
const arrows = () => rig!.find((o): o is typeof o => o.name.startsWith('arrow:')).map(({ name }) => name.slice(6)).sort()
/** On through the click's slop first, which is over a metre on this small screen. */
const drag = (name: string, [x, y, z]: World) => act(() => dragArrow(rig!, name, [[x * 10, y * 10, z * 10], [x, y, z]]))
const type = (name: string, size: number) => act(async () => numberOf(name).ask(size))

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  useColumnDrag.setState({ drag: null })
  useStairDrag.setState({ drag: null })
  useRailingEditDraft.setState({ edit: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('how far the held one goes', () => {
  it('is its own reach when it is alone', () => {
    expect(commonReach([{ value: 5, min: 1, max: 4 }])).toEqual({ min: 1, max: 4 })
  })

  it('ends where the first can go no further, either way', () => {
    expect(commonReach([{ value: 2, min: 1, max: 2.3 }, { value: 3, min: 0.5, max: 6 }])).toEqual({ min: 2, max: 3.3 })
  })

  it('is no way on, but every way back, when one is past its limit', () => {
    expect(commonReach([{ value: 5, min: 1, max: 4 }, { value: 2, min: 1, max: 4 }])).toEqual({ min: 1, max: 2 })
  })
})

describe('columns', () => {
  const column = (id: Id, x: number, own: Partial<Column> = {}): Column => ({ id, levelId: 'ground', at: { x, z: 0 }, section: 'square', width: 0.2, height: 2, finish: DEFAULT_FINISH.steel(), ...own })
  const house = (...columns: Column[]) => {
    const made = emptyDoc()
    for (const one of columns) made.columns[one.id] = one
    return made
  }
  const show = (...columns: Column[]) => open(house(...columns), 'column', columns.map(({ id }) => id), <ColumnsLayer />)

  it('grow by as much, each from its own height, in one step', async () => {
    await show(column('a', -1, { height: 1.5 }), column('b', 1))
    expect(arrows()).toEqual(['height', 'stands', 'width'])
    expect(arrowCentre(rig!, 'height')![0]).toBeCloseTo(1)
    await drag('height', [0, 0.4, 0])
    expect([doc().columns.a.height, doc().columns.b.height]).toEqual([1.9, 2.4])
    expect(commits()).toBe(1)
  })

  it('are all drawn as they will be while the arrow is held', async () => {
    await show(column('a', -1, { height: 1.5 }), column('b', 1))
    const from = arrowCentre(rig!, 'height')!
    await rig!.send('Down', from, 1)
    for (const far of [10, 1]) await rig!.send('Move', [from[0], from[1] + 0.4 * far, from[2]], 1)
    const { drag: held } = useColumnDrag.getState()
    expect([held?.column.height, held?.also?.map(({ height }) => height)]).toEqual([2.4, [1.9]])
    expect(commits()).toBe(0)
  })

  it('stop for all where one under a ceiling can go no higher', async () => {
    await show(column('a', -1, { base: 1, height: 1.8 }), column('b', 1))
    await drag('height', [0, 1.5, 0])
    expect([doc().columns.a.height, doc().columns.b.height]).toEqual([2, 2.2])
  })

  it('stand higher by as much', async () => {
    await show(column('a', -1, { base: 0.2 }), column('b', 1))
    // From near the foot: only there is it far enough from the other two on this small screen.
    sideView(rig!, [0.6, 0.5, -11.2])
    await rig!.frame()
    await drag('stands', [0, 0.5, 0])
    expect([doc().columns.a.base, doc().columns.b.base]).toEqual([0.7, 0.5])
    expect(commits()).toBe(1)
  })

  it('take a typed height each, but for one with no room for it, and one message says so', async () => {
    await show(column('a', -1, { base: 1, height: 1.5 }), column('b', 1), column('c', 3))
    await type('height', 2.5)
    expect(['a', 'b', 'c'].map((id) => doc().columns[id].height)).toEqual([1.5, 2.5, 2.5])
    expect(toasts()).toEqual(['1 of 3 stays as it was: No room for the column under the ceiling'])
    expect(commits()).toBe(1)
  })

  it('have no arrows when one of them follows another part', async () => {
    await show(column('a', -1), column('b', 1))
    await act(async () => useHouse.setState({ doc: house({ ...column('a', -1), follower: 'F' } as Column, column('b', 1)) }))
    expect(arrows()).toEqual([])
  })
})

describe('walls', () => {
  /** Two walls of a house with a storey over it, one after the other in front of the camera. */
  const house = () => {
    const made = docWith({ a: [-4, 0, -1, 0], b: [1, 0, 4, 0] })
    made.levels.push({ id: 'l1', height: 2.7 })
    return made
  }
  const show = (made = house()) => open(made, 'wall', ['a', 'b'], <WallArrows />)
  const tops = () => ['a', 'b'].map((id) => wallTop(doc(), doc().walls[id]))

  it('have the arrows for height, thickness and where they stand; their ends and bends are their own', async () => {
    await show()
    expect(arrows()).toEqual(['height', 'stands', 'thickness'])
    expect(arrowCentre(rig!, 'height')![0]).toBeGreaterThan(0)
  })

  it('grow by as much, in one step', async () => {
    const made = house()
    made.walls.a.low = 2
    await show(made)
    await drag('height', [0, 1, 0])
    expect(tops()).toEqual([3, 4])
    expect(commits()).toBe(1)
  })

  it('go down no further than the first door lets them, and say why', async () => {
    const made = addOpening(house(), 'd', 'a', 1.5)
    await show(made)
    await drag('height', [0, -2.5, 0])
    const [first, last] = tops()
    expect(first).toBe(last)
    expect(first).toBeGreaterThanOrEqual(made.openings.d.height)
    expect(first).toBeLessThan(3)
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toMatch(/reaches 2\.\d m/)
  })

  it('stand higher by as much, as far as the first door lets them', async () => {
    const made = addOpening(house(), 'd', 'a', 1.5)
    await show(made)
    await type('stands', 0.3)
    expect(['a', 'b'].map((id) => doc().walls[id].base)).toEqual([0.3, 0.3])
    // From near its foot: only there is it far enough from the other two on this small screen.
    sideView(rig!, [3.25, 0.5, -11])
    await rig!.frame()
    await drag('stands', [0, 3, 0])
    const [first, last] = ['a', 'b'].map((id) => doc().walls[id].base!)
    expect(first).toBe(last)
    // The door is as high as it can be under the wall's top, 3 m up, by steps of 5 cm.
    expect(first + made.openings.d.height).toBeLessThanOrEqual(3)
    expect(first + made.openings.d.height).toBeGreaterThan(2.95)
    expect(toasts()).toEqual(['A door or window would stick out of the top'])
    expect(commits()).toBe(2)
  })

  it('get thicker by as much, each from its own, as far as the first can', async () => {
    const made = house()
    made.walls.a.thickness = 0.3
    await show(made)
    const thick = () => ['a', 'b'].map((id) => wallThickness(doc().walls[id]))
    const [, before] = thick()
    const from = () => {
      const camera = rig!.camera()
      camera.position.set(2.5, 12, 3)
      camera.lookAt(2.5, 1.5, 0)
      camera.updateMatrixWorld()
      return rig!.frame()
    }
    await from()
    const out = Math.sign(arrowCentre(rig!, 'thickness')![2])
    await drag('thickness', [0, 0, 0.1 * out])
    const [first, last] = thick()
    expect(last).toBeGreaterThan(before)
    expect(first - 0.3).toBeCloseTo(last - before, 6)
    expect(commits()).toBe(1)
    await drag('thickness', [0, 0, 5 * out])
    const [most, other] = thick()
    expect(most).toBe(WALL_THICKNESS_MAX)
    expect(most - other).toBeCloseTo(0.3 - before, 6)
  })

  it('are given a typed thickness each', async () => {
    const made = house()
    made.walls.a.thickness = 0.3
    await show(made)
    await type('thickness', 0.2)
    expect(['a', 'b'].map((id) => wallThickness(doc().walls[id]))).toEqual([0.2, 0.2])
    expect(commits()).toBe(1)
  })

  it('a typed height is given to each, and a wall whose door is higher stays', async () => {
    await show(addOpening(house(), 'd', 'a', 1.5))
    await type('height', 1)
    expect(tops()).toEqual([3, 1])
    expect(toasts()[0]).toMatch(/^1 of 2 stays as it was: .*lower it first$/)
  })

  it('keep the outside face of each where it is', async () => {
    const made = docWith({ n: [-3, -3, 3, -3], e: [3, -3, 3, 3], s: [3, 3, -3, 3], w: [-3, 3, -3, -3] })
    const outer = (id: Id) => Math.min(...Object.values(wallSides(doc().walls[id])))
    await open(made, 'wall', ['n', 's'], <WallArrows />)
    const before = [outer('n'), outer('s')]
    await type('thickness', 0.3)
    expect([outer('n'), outer('s')]).toEqual(before)
  })
})

describe('stairs', () => {
  const stair = (id: Id, z: number, own: Partial<Stair> = {}): Stair => ({ id, levelId: 'ground', at: { x: -2, z }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair(), ...own })
  const house = (...stairs: Stair[]) => {
    const made = emptyDoc()
    for (const one of stairs) made.stairs[one.id] = one
    return made
  }
  const show = (...stairs: Stair[]) => open(house(...stairs), 'stair', stairs.map(({ id }) => id), <StairsLayer />)

  it('have the arrows for width and climb; how they turn is their own', async () => {
    await show(stair('a', -4), stair('b', 0, { bends: [{ steps: 9, turn: 'left' }] }))
    expect(arrows()).toEqual(['climb', 'head-left', 'head-right', 'left', 'right'])
  })

  it('climb higher by as much, and the held ones are all drawn so', async () => {
    await show(stair('a', -4, { climb: 2 }), stair('b', 0, { climb: 2.5 }))
    const from = arrowCentre(rig!, 'climb')!
    await rig!.send('Down', from, 1)
    for (const far of [10, 1]) await rig!.send('Move', [from[0], from[1] + 0.3 * far, from[2]], 1)
    expect(heldStairs(useStairDrag.getState().drag).map(({ id, climb }) => [id, climb])).toEqual([['a', 2.3], ['b', 2.8]])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect([doc().stairs.a.climb, doc().stairs.b.climb]).toEqual([2.3, 2.8])
    expect(commits()).toBe(1)
  })

  it('are given a typed width each', async () => {
    await show(stair('a', -4, { width: 0.9 }), stair('b', 0), stair('c', 4, { kind: 'spiral' }))
    await type('outer', 1.2)
    expect(['a', 'b', 'c'].map((id) => doc().stairs[id].width)).toEqual([1.2, 1.2, 1.2])
    expect(commits()).toBe(1)
  })

  it('stop for all where a wall stops the first', async () => {
    const made = docWith({ w: [-5, -3.2, 9, -3.2] })
    made.stairs.a = stair('a', -4)
    made.stairs.b = stair('b', 1)
    await open(made, 'stair', ['a', 'b'], <StairsLayer />)
    const camera = rig!.camera()
    camera.position.set(0, 14, 1)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    await drag('right', [0, 0, 1.8])
    const { a, b } = doc().stairs
    expect(a.width).toBe(b.width)
    expect(a.width).toBeLessThan(1.8)
    expect(toasts()).toHaveLength(1)
  })
})

describe('railings', () => {
  const railing = (id: Id, z: number, own: Partial<Railing> = {}): Railing => ({ ...railingOf(id, 'ground', [{ x: -2, z }, { x: 2, z }], 'bars', 0), ...own })
  const show = (...railings: Railing[]) => {
    const made = emptyDoc()
    for (const one of railings) made.railings[one.id] = one
    return open(made, 'railing', railings.map(({ id }) => id), <RailingHandles />)
  }
  const heights = (...ids: Id[]) => ids.map((id) => doc().railings[id].height)

  it('have the height’s arrow alone; their points are their own', async () => {
    await show(railing('a', -2), railing('b', 0))
    expect(arrows()).toEqual(['railing-height'])
    expect(rig!.find((o): o is typeof o => o.name.startsWith('railing-handle:'))).toEqual([])
  })

  it('grow by as much, as far as the first can', async () => {
    await show(railing('a', -2, { height: 0.9 }), railing('b', 0))
    await drag('railing-height', [0, 0.1, 0])
    expect(heights('a', 'b')).toEqual([1, 1.1])
    expect(commits()).toBe(1)
    await drag('railing-height', [0, 4, 0])
    const [first, last] = heights('a', 'b')
    expect(last - first).toBeCloseTo(0.1)
  })

  it('a typed height too high for a railing is given to the screen alone', async () => {
    await show(railing('a', -2), railing('b', 0, { kind: 'screen', height: 2.4 }))
    await type('railing-height', 3)
    expect(heights('a', 'b')).toEqual([1, 3])
    expect(toasts()[0]).toMatch(/^1 of 2 stays as it was: A railing is no higher than \d\.\d\d m$/)
  })
})

describe('repeats', () => {
  const show = () => {
    const made = docWith({ a: [-4, 0, -3, 0], b: [-4, 3, -3, 3] })
    made.repeats.p = { id: 'p', members: [{ kind: 'wall', id: 'a' }], along: { x: 2, y: 0, z: 0 }, count: 2 }
    made.repeats.q = { id: 'q', members: [{ kind: 'wall', id: 'b' }], along: { x: 2, y: 0, z: 0 }, count: 3 }
    return open(made, 'repeat', ['p', 'q'], <RepeatLayer />, [0, 1, 0])
  }
  const counts = () => [doc().repeats.p.count, doc().repeats.q.count]

  it('get as many copies more, and a typed number each', async () => {
    await show()
    await drag('repeat-count', [4, 0, 0])
    expect(counts()).toEqual([4, 5])
    expect(commits()).toBe(1)
    await type('repeat-count', 2)
    expect(counts()).toEqual([2, 2])
    expect(commits()).toBe(2)
  })
})
