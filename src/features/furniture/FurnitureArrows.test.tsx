// The size arrows of furniture and plants (SPEC v57 rules 16 and 26), dragged through R3F's real event system.
import { act } from 'react'
import { type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FURNITURE_SIZE_MIN } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { lotHalf } from '../../core/lot'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Furniture } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, heldNumbers, numberOf, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { FurnitureLayer } from './FurnitureLayer'
import { tidySize } from './furnitureEdit'
import { kindInfo, sizeLimits } from './furnitureKinds'
import { drawnHeight, furniturePoint } from './furniturePose'
import { endSizing, roomToSize, sizePieces, useFurnitureSizing } from './furnitureSizing'

vi.mock('@react-three/drei', () => ({ Edges: () => null, Line: () => null, Html: () => null }))

const piece = (id: string, kind: string, more: Partial<Furniture> = {}): Furniture => {
  const { width, depth, height } = kindInfo(kind)
  return { id, levelId: 'ground', kind: kind as Furniture['kind'], at: { x: 0, z: 0 }, rotationDeg: 0, width, depth, height, ...more }
}

let rig: Rig
async function open(pieces: Furniture[], selected = pieces.map(({ id }) => id)) {
  const house = emptyDoc()
  for (const one of pieces) house.furniture[one.id] = one
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected(selected.map((id) => ({ kind: 'furniture', id })))
  rig = await mountScene(<FurnitureLayer />, { width: 1000, height: 1000 })
  await rig.frame()
}

const own = (id: string) => useHouse.getState().doc.furniture[id]
const history = () => useHouse.getState().past.map(({ label }) => label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const all = () => rig.find((o): o is Object3D => o.name.startsWith('arrow:furniture-'))
const names = () => all().map((o) => o.name.slice('arrow:furniture-'.length)).sort()
const shown = () =>
  all()
    .filter((o) => {
      for (let one: Object3D | null = o; one; one = one.parent) if (!one.visible) return false
      return true
    })
    .map((o) => o.name.slice('arrow:furniture-'.length))
    .sort()
const pull = async (side: string, by: World[]) => {
  await dragArrow(rig, `furniture-${side}`, by)
  await act(async () => {})
  await rig.frame()
}
const type = (side: string, size: number) => act(async () => numberOf(`furniture-${side}`).ask(size))
const near = (value: number) => expect.closeTo(value, 6)
/** The middle of a side on the plan. */
const side = (one: Furniture, x: number, z: number) => furniturePoint(one, { x: (x * one.width) / 2, z: (z * one.depth) / 2 })

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useFurnitureSizing.setState({ sized: null })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

it('one of a storey below the one in view keeps them, one of a storey above has none (SPEC v57 rule 16)', async () => {
  await open([piece('a', 'sofa-3')])
  await act(async () => useHouse.getState().commit('Storeys', (draft) => void draft.levels.push({ id: 'up', height: 3 })))
  const see = (activeLevelId: string) => act(async () => useUI.setState({ activeLevelId }))
  const own = names()
  await see('up')
  expect(names()).toEqual(own)
  await act(async () => useHouse.getState().commit('Up', (draft) => void (draft.furniture.a.levelId = 'up')))
  expect(names()).toEqual(own)
  await see('ground')
  expect(names()).toEqual([])
})

describe('which arrows a piece has', () => {
  it('one for each size its kind may change, the width at both sides', async () => {
    const has = async (kind: string) => {
      await open([piece('p', kind)])
      const found = names()
      await rig.unmount()
      return found
    }
    expect(await has('sofa-3')).toEqual(['front', 'height', 'left', 'right'])
    expect(await has('basin')).toEqual(['left', 'right'])
    expect(await has('wc')).toEqual([])
    await open([piece('p', 'tree')])
    expect(names()).toEqual(['front', 'height', 'left', 'right'])
  })

  it('none in Edit mode, on a locked or hidden one, or among other things', async () => {
    await open([piece('p', 'sofa-3')])
    const now = async (change: () => void) => {
      await act(async () => change())
      return names().length
    }
    expect(await now(() => useUI.setState({ editing: true }))).toBe(0)
    expect(await now(() => useUI.setState({ editing: false }))).toBe(4)
    expect(await now(() => useUI.getState().setSelected([{ kind: 'wall', id: 'w' }, { kind: 'furniture', id: 'p' }]))).toBe(0)
    expect(await now(() => useUI.getState().setSelected([{ kind: 'furniture', id: 'p' }]))).toBe(4)
    for (const flag of ['locked', 'hidden'] as const) {
      expect(await now(() => useHouse.getState().commit('Flag', (draft) => void (draft.furniture.p[flag] = true)))).toBe(0)
      // What is locked or hidden is let go of.
      useHouse.getState().undo()
      expect(await now(() => useUI.getState().setSelected([{ kind: 'furniture', id: 'p' }]))).toBe(4)
    }
  })

  it('from far above the width stays and the height, a dot in the middle, waits', async () => {
    await open([piece('p', 'dining-chair')])
    rig.camera().position.y = 60
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(shown()).toContain('right')
    expect(shown()).not.toContain('height')
  })
})

describe('pulling one', () => {
  it('moves that side alone, in one step to undo, and shows it the while', async () => {
    await open([piece('p', 'sofa-3', { width: 2, depth: 0.9 })])
    // Near enough that the depth has room beside the height, a dot from here.
    rig.camera().position.y = 10
    rig.camera().updateMatrixWorld()
    await rig.frame()
    const before = own('p')
    const from = arrowCentre(rig, 'furniture-right')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 0.4, from[1], from[2]], 1)
    expect([history(), useFurnitureSizing.getState().sized?.p.width, heldNumbers()]).toEqual([[], near(2.4), ['2.40 m']])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect(own('p')).toEqual({ ...before, width: 2.4, at: { x: near(0.2), z: 0 } })
    await pull('front', [[0, 0, 0.1], [0, 0, 0.3]])
    expect([own('p').depth, side(own('p'), 0, -1).z]).toEqual([1.2, near(-0.45)])
    expect(history()).toEqual(['Resize furniture', 'Resize furniture'])
    await act(async () => useHouse.getState().undo())
    await act(async () => useHouse.getState().undo())
    expect(own('p')).toEqual(before)
  })

  it('of a turned and of a mirrored one too', async () => {
    for (const more of [{ rotationDeg: 90 }, { rotationDeg: 90, mirrored: true as const }]) {
      await open([piece('p', 'sofa-3', { width: 2, ...more })])
      const back = side(own('p'), -1, 0)
      // Its right is down the screen now.
      await pull('right', [[0, 0, 0.1], [0, 0, 0.5]])
      expect([own('p').width, side(own('p'), -1, 0)]).toEqual([2.5, { x: near(back.x), z: near(back.z) }])
      await rig.unmount()
    }
    await open([])
  })

  it('grows a tree, a shrub and a round table about their middle, by twice the pull', async () => {
    for (const kind of ['tree', 'small-tree', 'shrub', 'dining-table-round']) {
      await open([piece('p', kind)])
      const { width } = own('p')
      await pull('left', [[-0.1, 0, 0], [-0.25, 0, 0]])
      expect([kind, own('p').at, own('p').width]).toEqual([kind, { x: 0, z: 0 }, near(width + 0.5)])
      await rig.unmount()
    }
    await open([])
  })

  it('makes it higher at its top, and lower at the foot of what hangs', async () => {
    await open([piece('p', 'bookshelf')])
    sideView(rig)
    await rig.frame()
    await pull('height', [[0, 0.1, 0], [0, 0.3, 0]])
    expect(own('p').height).toBeCloseTo(kindInfo('bookshelf').height + 0.3, 6)
    await rig.unmount()
    // Stored longer than its storey lets it hang: it is drawn as long as that, and pulled from there.
    await open([piece('p', 'pendant', { height: 5, width: 1 })])
    sideView(rig)
    rig.camera().position.z = 5
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(numberOf('furniture-height').reads()).not.toBe('5.00 m')
    const drawn = numberOf('furniture-height').props.value()!
    // Its width is its shade's, which hangs at its foot.
    expect(arrowCentre(rig, 'furniture-right')![1] - arrowCentre(rig, 'furniture-height')![1]).toBeLessThan(0.5)
    await pull('height', [[0, 0.1, 0], [0, 0.5, 0]])
    expect(own('p').height).toBeLessThan(drawn)
    expect(own('p').height).toBeGreaterThan(drawn - 0.6)
  })

  it('stops at its smallest, and where its middle would leave the lot, and says why', async () => {
    await open([piece('p', 'sofa-3', { width: 2 })])
    await pull('right', [[-0.5, 0, 0], [-4, 0, 0]])
    expect([own('p').width, side(own('p'), -1, 0).x, toasts()]).toEqual([FURNITURE_SIZE_MIN, near(-1), []])
    await rig.unmount()
    const edge = lotHalf(emptyDoc()).x
    await open([piece('p', 'sofa-3', { width: 2, at: { x: edge - 0.2, z: 0 } })])
    rig.camera().position.x = edge
    rig.camera().updateMatrixWorld()
    await rig.frame()
    await pull('right', [[0.2, 0, 0], [1, 0, 0]])
    expect([own('p').at.x, own('p').width, toasts()]).toEqual([near(edge), near(2.4), [OFF_LOT]])
  })

  it('takes a new height where its middle stands a hair off the lot, as height moves nothing', async () => {
    await open([piece('p', 'bookshelf', { at: { x: lotHalf(emptyDoc()).x + 1e-9, z: 0 } })])
    await type('height', 1.2)
    expect([own('p').height, toasts()]).toEqual([1.2, []])
    expect(sizePieces([own('p')], 'height', 0.1)).toBeUndefined()
    expect(useFurnitureSizing.getState().sized!.p.height).toBeCloseTo(1.3, 6)
  })

  it('changes nothing where it is let go as it began, and with Esc, which keeps it selected', async () => {
    await open([piece('p', 'sofa-3')])
    await pull('right', [[0.5, 0, 0], [0, 0, 0]])
    expect([history(), useFurnitureSizing.getState().sized]).toEqual([[], null])
    const from = arrowCentre(rig, 'furniture-right')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 0.5, from[1], from[2]], 1)
    await act(async () => void emitToolKey('Escape'))
    expect([history(), useFurnitureSizing.getState().sized, useUI.getState().selected.length]).toEqual([[], null, 1])
  })
})

describe("a kitchen run's sink and hob", () => {
  const run = (more: Partial<Furniture> = {}) => piece('run', 'kitchen-run', { width: 3, marks: [{ kind: 'sink', at: 0.9 }, { kind: 'hob', at: 2 }], ...more })
  /** Where they stand in the room. */
  const places = () => own('run').marks!.map(({ at }) => furniturePoint(own('run'), { x: (own('run').mirrored ? -1 : 1) * (at - own('run').width / 2), z: 0 }))

  for (const [name, more, out] of [
    ['straight', {}, [1, 0]],
    ['turned', { rotationDeg: 90 }, [0, 1]],
    ['mirrored', { mirrored: true }, [1, 0]],
    ['mirrored and turned', { mirrored: true, rotationDeg: 90 }, [0, 1]],
  ] as const) {
    it(`stay where they stand in the room, whichever side is pulled: ${name}`, async () => {
      await open([run(more)])
      const before = places().map(({ x, z }) => ({ x: near(x), z: near(z) }))
      for (const [which, way] of [['right', 1], ['left', -1]] as const) {
        const by = (metres: number): World => [way * out[0] * metres, 0, way * out[1] * metres]
        await pull(which, [by(0.2), by(0.5)])
        expect(places()).toEqual(before)
        await pull(which, [by(-0.2), by(-0.3)])
        expect(places()).toEqual(before)
      }
      expect(own('run').width).toBeCloseTo(3.4, 6)
      // Typed as pulled.
      await type('left', 3.8)
      expect(places()).toEqual(before)
    })
  }

  it('are held at the new end where the run no longer reaches them, and are back where the pull goes back', async () => {
    await open([run()])
    const from = arrowCentre(rig, 'furniture-left')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0] + 1.5, from[1], from[2]], 1)
    expect(useFurnitureSizing.getState().sized!.run.marks!.map(({ at }) => at)).toEqual([0, near(0.5)])
    await rig.send('Move', [from[0] + 0.5, from[1], from[2]], 1)
    expect(useFurnitureSizing.getState().sized!.run.marks!.map(({ at }) => at)).toEqual([near(0.4), near(1.5)])
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect([own('run').marks!.map(({ at }) => at), history()]).toEqual([[near(0.4), near(1.5)], ['Resize furniture']])
  })
})

describe('of several pieces', () => {
  const three = () => [piece('a', 'sofa-3', { width: 1, at: { x: -3, z: -3 }, rotationDeg: 180 }), piece('fixed', 'wc', { at: { x: 3, z: -3 } }), piece('b', 'sofa-3', { width: 2 })]

  it('they stand at the one selected last, and all grow by as much at the same side of their own', async () => {
    await open(three())
    expect(names()).toHaveLength(4)
    const across = side(own('a'), -1, 0)
    await pull('right', [[0.2, 0, 0], [0.3, 0, 0]])
    expect([own('a').width, own('b').width, own('fixed').width, history()]).toEqual([near(1.3), near(2.3), 0.4, ['Resize furniture']])
    expect(side(own('a'), -1, 0)).toEqual({ x: near(across.x), z: near(across.z) })
    expect(own('b').at.x).toBeCloseTo(0.15, 6)
  })

  it('and all stop where the first can go no further', async () => {
    await open(three())
    await pull('right', [[-0.5, 0, 0], [-1.8, 0, 0]])
    expect([own('a').width, own('b').width]).toEqual([FURNITURE_SIZE_MIN, near(2 - (1 - FURNITURE_SIZE_MIN))])
  })

  it('pendants are pulled from where they are drawn, each from what its own storey lets it hang, whatever is stored', async () => {
    const [one, both] = [[piece('b', 'pendant', { height: 3 })], [piece('a', 'pendant', { height: 1, at: { x: -3, z: 0 } }), piece('low', 'pendant', { height: 4, at: { x: 3, z: 0 }, levelId: 'low' }), piece('b', 'pendant', { height: 3 })]]
    await open(both)
    await act(async () => useHouse.setState(({ doc }) => ({ doc: { ...doc, levels: [...doc.levels, { id: 'low', height: 2 }] } })))
    const [drawn, low] = [own('b'), own('low')].map((one) => drawnHeight(useHouse.getState().doc, one))
    expect([drawn < 3, low < drawn]).toEqual([true, true])
    expect(numberOf('furniture-height').props.value()).toBe(tidySize(drawn))
    await act(async () => void sizePieces(both, 'height', -0.1))
    const sized = () => Object.values(useFurnitureSizing.getState().sized!).map(({ height }) => height)
    expect(sized()).toEqual([near(0.9), near(low - 0.1), near(drawn - 0.1)])
    // Back where it began they are as they were stored, and a size its kind does not have is never drawn, nor kept.
    await act(async () => void sizePieces(both, 'height', 0))
    expect(sized()).toEqual([1, 4, 3])
    await act(async () => void sizePieces(both, 'height', -2.5))
    expect(Math.min(...sized())).toBe(sizeLimits('pendant', 'height')[0])
    await act(async () => endSizing(false))
    // The first to be as short as it can be is the one of 1 m.
    const [min] = sizeLimits('pendant', 'height')
    expect(roomToSize(useHouse.getState().doc, both, 'height')).toEqual({ less: near(min - 1), more: 0 })
    expect(roomToSize(useHouse.getState().doc, one, 'height')).toEqual({ less: near(min - drawn), more: 0 })
  })

  it('a typed size is given to each, and one message says how many cannot take it', async () => {
    await open(three())
    await type('right', 1.6)
    expect([own('a').width, own('b').width, own('fixed').width]).toEqual([1.6, 1.6, 0.4])
    expect([history(), toasts()]).toEqual([['Resize furniture'], ['1 of 3 stays as it was: that size is not for them']])
  })

  it('and so is the one the last of them has already', async () => {
    await open(three().filter(({ id }) => id !== 'fixed'))
    await type('right', 2)
    expect([own('a').width, own('b').width, history(), toasts()]).toEqual([2, 2, ['Resize furniture'], []])
  })
})
