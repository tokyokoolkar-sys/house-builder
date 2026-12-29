// A dormer held on its roof (SPEC v57 rules 16 and 18): what takes it and lets it go, and its size arrows.
import { act } from 'react'
import { type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DORMER_FRONT_MAX, DORMER_WIDTH_MIN } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { Dormer, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, heldNumbers, numberOf, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { turningRing } from '../../scene/group/gestures'
import { pressEscape } from '../bar/barStore'
import { barThing } from '../bar/barThing'
import { removeHeld } from '../bar/held'
import { thingRecord } from '../bar/kinds'
import { enterView, leaveView } from '../view/view'
import { mountScene, type Rig, type World } from '../walls/testRig'
import { armDormer, newDormer } from './dormerEdit'
import { DORMER_MISFIT } from './dormers'
import { heldDormer, takeDormer, useHeldDormer } from './heldDormer'
import { useRoofDraft } from './roofDraft'
import { RoofsLayer } from './RoofsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const at = (x: number, z: number): Vec2 => ({ x, z })
/** 12 by 8 m, its ridge along x at z = 0; its dormers on the slope that falls toward the camera of `sideView`. */
const roof = (dormers: Dormer[] = []): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: [at(-6, -4), at(6, -4), at(6, 4), at(-6, 4)],
  bulges: [0, 0, 0, 0],
  style: 'gable',
  pitchDeg: 45,
  pitchDegB: 45,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3, 0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
  dormers,
})
const dormer = (id: string, x: number, patch: Partial<Dormer> = {}): Dormer => ({ ...newDormer(emptyDoc(), roof(), at(x, 3), id), width: 1.4, frontHeight: 1, ...patch })

const SCREEN = { width: 2560, height: 1440 }
let rig: Rig

async function open(dormers: Dormer[] = [dormer('a', 0), dormer('b', 3.4)], patch: Partial<RoofShape> = {}) {
  const doc = emptyDoc()
  doc.roofs.r = { ...roof(dormers), ...patch }
  doc.roofs.other = { ...roof([dormer('a', 0)]), id: 'other', levelId: 'ground', nodes: roof().nodes.map(({ x, z }) => at(x, z - 9)), dormers: [{ ...dormer('a', 0), at: at(0, -6) }] }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', editing: false, viewing: null, cutaway: 'up', activeLevelId: 'ground', toasts: [] })
  useUI.getState().setSelected([{ kind: 'roof', id: 'r' }])
  rig = await mountScene(<RoofsLayer />, SCREEN)
  sideView(rig, [0, 4, 3])
  await rig.frame()
}
const take = async (id = 'a') => {
  await act(async () => void takeDormer('r', id))
  await rig.frame()
}

const own = (id = 'a') => useHouse.getState().doc.roofs.r.dormers!.find((one) => one.id === id)!
const history = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map(({ message }) => message)
const heldId = () => useHeldDormer.getState().held?.dormerId ?? null
const names = (start: string) => rig.find((o): o is Object3D => o.name.startsWith(start)).map((o) => o.name.slice(start.length)).sort()
const pull = async (name: string, by: World[]) => {
  await dragArrow(rig, name, by)
  await act(async () => {})
  await rig.frame()
}
/** The middle of a dormer's front, which its window fills. */
const front = (x: number): World => [x, 4.8, 3]

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useRoofDraft.setState({ edit: null, selectedEdge: null })
  useHeldDormer.setState({ held: null })
})
afterEach(async () => {
  armDormer(null)
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('what takes a dormer', () => {
  // Clear of the ball in the middle of their slope, which would take the click.
  const APART = [dormer('a', -2.5), dormer('b', 2.5)]

  it('is a click on one of the roof that is selected, its window too; the roof stays the selected thing', async () => {
    await open(APART)
    const before = useUI.getState().selected
    await rig.click(front(-2.5))
    expect([heldId(), useUI.getState().selected]).toEqual(['a', before])
    await rig.frame()
    await rig.click(front(2.5))
    expect(heldId()).toBe('b')
  })

  it('is not the click that selects its roof', async () => {
    await open(APART)
    await act(async () => useUI.getState().setSelected([]))
    // Beside its window, through which the pointer goes as it did before v57.
    await rig.click([-2.5, 5.75, 3])
    expect([useUI.getState().selection?.id, heldId()]).toEqual(['r', null])
    await rig.click(front(-2.5))
    expect(heldId()).toBe('a')
  })

  it('is a click on its ball too, but not a drag of it', async () => {
    await open(APART)
    const [ball] = rig.find((o): o is Object3D => o.name === 'roof-handle:dormer:a')
    const p = ball.position.toArray()
    await rig.send('Down', p, 1)
    await rig.send('Move', [p[0] + 1, p[1], p[2]], 1)
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    await rig.send('Click', [p[0] + 1, p[1], p[2]])
    expect([history(), heldId()]).toEqual([['Move dormer'], null])
    // On a page the window hears each press.
    window.dispatchEvent(new Event('pointerdown'))
    await rig.click(ball.position.toArray())
    expect(heldId()).toBe('a')
  })

  it('is no click in Edit mode, on a locked roof, or while a dormer waits to be placed', async () => {
    await open(APART)
    await act(async () => useUI.setState({ editing: true }))
    await rig.click(front(-2.5))
    expect(heldId()).toBeNull()
    await act(async () => useUI.setState({ editing: false }))
    armDormer('r')
    await rig.click(front(-2.5))
    expect(heldId()).toBeNull()
    armDormer(null)
    await act(async () => useHouse.getState().commit('Lock', (draft) => void (draft.roofs.r.locked = true)))
    await act(async () => useUI.setState({ selected: [{ kind: 'roof', id: 'r' }], selection: { kind: 'roof', id: 'r' } }))
    await rig.click(front(-2.5))
    expect([heldId(), names('roof-handle:')]).toEqual([null, []])
  })
})

describe('while a dormer is held', () => {
  it('it has the bar, with no More while there is nothing in it, and the handles and the ring of its roof wait', async () => {
    await open()
    expect(names('arrow:')).toContain('top')
    expect(turningRing()).not.toBeNull()
    await take()
    expect(barThing()).toMatchObject({ kind: 'dormer', id: 'r/a' })
    expect(thingRecord('dormer')?.More).toBeUndefined()
    expect(names('arrow:')).toEqual(['dormer-front', 'dormer-width:left', 'dormer-width:right'])
    // Every dormer of the roof keeps the ball that moves it.
    expect(names('roof-handle:dormer:')).toEqual(['a', 'b'])
    expect(turningRing()).toBeNull()
    await act(async () => void pressEscape(false))
    expect([heldId(), useUI.getState().selection?.id]).toEqual([null, 'r'])
    expect(names('arrow:')).toContain('top')
    expect(turningRing()).not.toBeNull()
  })

  it('Delete takes it and leaves the roof, in one undo step, and undo does not take hold of it again', async () => {
    await open()
    await take()
    await act(async () => void removeHeld())
    expect([useHouse.getState().doc.roofs.r.dormers?.map(({ id }) => id), history(), heldId()]).toEqual([['b'], ['Delete dormer'], null])
    await act(async () => useHouse.getState().undo())
    expect([heldId(), barThing()?.kind]).not.toContain('dormer')
  })

  it('is let go by another selection, a tool, View mode, Edit mode, another house, a click on the roof, and by the undo it goes with', async () => {
    const ways: [string, () => unknown][] = [
      ['selection', () => useUI.getState().setSelected([{ kind: 'roof', id: 'other' }])],
      ['tool', () => useUI.getState().setTool('wall')],
      ['view', () => enterView()],
      ['edit', () => useUI.getState().setEditing(true)],
      ['house', () => useHouse.getState().load(emptyDoc())],
      ['undo', () => useHouse.getState().undo()],
    ]
    for (const [name, way] of ways) {
      await open([dormer('b', 4)])
      await act(async () => useHouse.getState().commit('Add dormer', (draft) => void draft.roofs.r.dormers!.push(dormer('a', 0))))
      await take()
      expect(heldId(), name).toBe('a')
      await act(async () => void way())
      expect([name, heldId(), heldDormer()]).toEqual([name, null, null])
      if (name === 'view') await act(async () => leaveView())
      await rig.unmount()
    }
    await open()
    await take()
    await rig.click([-3, 4, 3])
    expect([heldId(), useUI.getState().selection?.id]).toEqual([null, 'r'])
  })

  it('tells the bar where its front and its ridge are', async () => {
    await open()
    await take()
    const points = thingRecord('dormer')!.outline!(useHouse.getState().doc, 'r/a')
    expect(points).toHaveLength(6)
    expect(points.slice(0, 4).map(({ x }) => Math.round(Math.abs(x) * 100) / 100)).toEqual([0.7, 0.7, 0.7, 0.7])
    expect(thingRecord('dormer')!.outline!(useHouse.getState().doc, 'r/b')).toEqual([])
  })
})

describe('the size arrows of a dormer', () => {
  /** The left and the right end of its front, seen from outside. */
  const ends = () => [own().at.x - own().width / 2, own().at.x + own().width / 2].map((x) => Math.round(x * 1000) / 1000)

  it('widen it at the side that is pulled, and the one across stays, in one undo step', async () => {
    await open()
    await take()
    const right = arrowCentre(rig, 'dormer-width:left')![0] > 0 ? 'left' : 'right'
    const left = right === 'left' ? 'right' : 'left'
    await pull(`dormer-width:${right}`, [[0.1, 0, 0], [0.3, 0, 0]])
    expect([ends(), own().at.z, history()]).toEqual([[-0.7, 1], 3, ['Change dormer width']])
    await pull(`dormer-width:${left}`, [[-0.1, 0, 0], [-0.4, 0, 0]])
    expect(ends()).toEqual([-1.1, 1])
    await act(async () => useHouse.getState().undo())
    expect(ends()).toEqual([-0.7, 1])
    expect(heldId()).toBe('a')
  })

  it('stop at the dormer beside it and at the roof’s end, and say why once', async () => {
    await open()
    await take()
    // The left end of b's front is at 2.7, on its outside; the roof's end is as far as 6.3 on the other.
    await pull('dormer-width:left', [[1, 0, 0], [2.4, 0, 0], [2.5, 0, 0]])
    expect(own().at.x + own().width / 2).toBeCloseTo(2.7, 6)
    expect(toasts()).toEqual([DORMER_MISFIT])
    expect(own('b')).toMatchObject({ width: 1.4, at: { x: 3.4, z: 3 } })
  })

  it('raise its front as far as its face and its limit have room', async () => {
    await open()
    await take()
    await pull('dormer-front', [[0, 0.1, 0], [0, 0.5, 0]])
    expect([own().frontHeight, own().at, history()]).toEqual([1.5, { x: 0, z: 3 }, ['Change dormer front height']])
    await pull('dormer-front', [[0, 2, 0], [0, 6, 0]])
    // Its ridge meets the roof's before that.
    expect(own().frontHeight).toBeLessThan(DORMER_FRONT_MAX + 1e-9)
    expect(own().frontHeight).toBeGreaterThan(1.5)
  })

  it('change nothing where they are let go as they began, or given up with Esc, which keeps hold of it', async () => {
    await open()
    await take()
    await pull('dormer-front', [[0, 0.3, 0], [0, 0, 0]])
    expect(history()).toEqual([])
    const [x, y, z] = arrowCentre(rig, 'dormer-front')!
    await rig.send('Down', [x, y, z], 1)
    await rig.send('Move', [x, y + 0.5, z], 1)
    expect(useRoofDraft.getState().edit?.roof.dormers?.[0].frontHeight).toBe(1.5)
    expect(heldNumbers()).toEqual(['1.50 m'])
    await act(async () => void emitToolKey('Escape'))
    expect([useRoofDraft.getState().edit, history(), heldId()]).toEqual([null, [], 'a'])
  })

  it('are typed as they are pulled, and refused in the card’s words', async () => {
    await open()
    await take()
    // The one beside it is in the way: nothing changes.
    await act(async () => numberOf('dormer-width:left').ask(3.5))
    expect([own().width, history(), toasts()]).toEqual([1.4, [], [DORMER_MISFIT]])
    await act(async () => numberOf('dormer-width:left').ask(1.8))
    expect([own().width, own().at.x]).toEqual([1.8, expect.closeTo(0.2, 9)])
    await act(async () => numberOf('dormer-width:left').ask(0.1))
    expect(own().width).toBe(DORMER_WIDTH_MIN)
    await act(async () => numberOf('dormer-width:right').ask(2))
    expect(history()).toEqual(['Change dormer width', 'Change dormer width', 'Change dormer width'])
  })

  it('wait where they come too close: the ball stays, and the front goes before the sides', async () => {
    await open()
    await take()
    const shown = () => rig.find((o): o is Object3D => /^arrow:dormer|^roof-handle:dormer:a/.test(o.name)).filter((o) => {
      for (let one: Object3D | null = o; one; one = one.parent) if (!one.visible) return false
      return true
    }).map((o) => o.name).sort()
    expect(shown()).toHaveLength(4)
    rig.camera().position.set(0, 4, 300)
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(shown()).toEqual(['roof-handle:dormer:a'])
  })
})
