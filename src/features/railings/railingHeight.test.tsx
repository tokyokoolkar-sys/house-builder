// The arrow for a selected railing's height (SPEC v55 rule 47), pulled through the real events.
import { act } from 'react'
import { Vector3, type BoxGeometry, type Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { emitToolKey } from '../../core/toolKeys'
import { useHouse } from '../../core/store'
import type { Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, arrowStart, dragArrow, pixelsApart, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, SIZE, type Rig, type World } from '../walls/testRig'
import { useRailingEditDraft } from './railingDrag'
import { RailingHandles } from './RailingHandles'
import { railingOf } from './railingPlace'
import { useRailingSettings } from './railingSettings'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const NAME = 'railing-height'
let rig: Rig

/** The railing seen from 3.5 m in front, where 5 cm are about a pixel. */
async function open(patch: Partial<Railing> = {}) {
  const doc = emptyDoc()
  doc.railings.r = { ...railingOf('r', doc.levels[0].id, [{ x: -1, z: 0 }, { x: 0, z: 0 }, { x: 3, z: 0 }], 'bars', 0), ...patch }
  useHouse.getState().load(doc)
  // A load lets go of what follows nothing.
  if (patch.follower) useHouse.setState({ doc })
  useUI.setState({ tool: 'select', editing: false, viewing: null })
  useUI.getState().setSelection({ kind: 'railing', id: 'r' })
  rig = await mountScene(<RailingHandles />)
  sideView(rig, [1.5, 1.5, -8.5])
  await rig.frame()
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useRailingSettings.setState({ look: 'glass', height: 1.2 })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

const stored = () => useHouse.getState().doc.railings.r
const steps = () => useHouse.getState().past.length
const up = (y: number): World[] => [[0, y / 2, 0], [0, y, 0]]

describe('the arrow for a railing’s height', () => {
  it('stands over the ball of the longest run, clear of it from near and from far', async () => {
    await open()
    expect(arrowStart(rig, NAME)![0]).toBeCloseTo(1.5)
    for (const away of [2, 12, 60]) {
      rig.camera().position.set(1.5, 1, away)
      rig.camera().updateMatrixWorld()
      await rig.frame()
      const ball = Math.max(8, 0.05 / ((2 * away * Math.tan((75 / 2) * (Math.PI / 180))) / SIZE))
      expect(pixelsApart(rig, [1.5, 1, 0], arrowStart(rig, NAME)!)).toBeGreaterThan(ball)
    }
  })

  it('pulls it in steps of 0.05 m, one undo step, and the tool’s next railing takes after it', async () => {
    await open()
    await act(() => dragArrow(rig, NAME, up(0.23)))
    expect(stored().height).toBe(1.25)
    expect(steps()).toBe(1)
    expect(useRailingSettings.getState()).toEqual({ look: 'plain-bars', height: 1.25 })
    await act(async () => useHouse.getState().undo())
    expect(stored().height).toBe(1)
    // What is undone changes nothing in the hand.
    expect(useRailingSettings.getState().height).toBe(1.25)
  })

  it('pulls it to a centimetre with Shift', async () => {
    await open()
    const [x, y, z] = arrowCentre(rig, NAME)!
    await rig.send('Down', [x, y, z], 1)
    await rig.send('Move', [x, y + 0.232, z], 1, false, true)
    expect(useRailingEditDraft.getState().edit?.railing.height).toBe(1.23)
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect(stored().height).toBe(1.23)
  })

  it.each([['bars', 1.5], ['picket', 1.8], ['screen', 6]] as const)('holds %s to 0.3 and %d m', async (kind, most) => {
    await open({ kind })
    // From 9 m: nearer by, the arrow of a railing 6 m high is over the edge of the picture.
    sideView(rig, [1.5, 1.5, -3])
    await rig.frame()
    await act(() => dragArrow(rig, NAME, up(9)))
    expect(stored().height).toBe(most)
    await rig.frame()
    await act(() => dragArrow(rig, NAME, up(-9)))
    expect(stored().height).toBe(0.3)
  })

  it('shows the height as it is pulled, and Esc puts it back and keeps the selection', async () => {
    await open()
    const [x, y, z] = arrowCentre(rig, NAME)!
    await rig.send('Down', [x, y, z], 1)
    await rig.send('Move', [x, y + 0.3, z], 1)
    expect(useRailingEditDraft.getState().edit?.railing.height).toBe(1.3)
    await act(async () => void emitToolKey('Escape'))
    expect(useRailingEditDraft.getState().edit).toBeNull()
    expect(stored().height).toBe(1)
    expect(steps()).toBe(0)
    expect(useUI.getState().selection).toEqual({ kind: 'railing', id: 'r' })
  })

  it('is caught by an area at least 44 px across (rule 32)', async () => {
    await open()
    const [hit] = rig.find((o): o is Mesh => o.name === `arrow:${NAME}`)
    const { width, height, depth } = (hit.geometry as BoxGeometry).parameters
    const side = Math.min(width, height, depth) * hit.getWorldScale(new Vector3()).x
    const [x, y, z] = arrowCentre(rig, NAME)!
    expect(pixelsApart(rig, [x - side / 2, y, z], [x + side / 2, y, z])).toBeGreaterThanOrEqual(43.9)
  })

  it('is left out from straight above, where it would lie on its ball', async () => {
    await open()
    const drawn = () => {
      const [hit] = rig.find((o): o is typeof o => o.name === `arrow:${NAME}`)
      for (let o: typeof hit | null = hit; o; o = o.parent) if (!o.visible) return false
      return true
    }
    expect(drawn()).toBe(true)
    rig.camera().position.set(1.5, 20, 0.01)
    rig.camera().lookAt(1.5, 0, 0)
    rig.camera().updateMatrixWorld()
    await rig.frame()
    expect(drawn()).toBe(false)
  })

  it('is not there for a railing whose height follows another part’s', async () => {
    await open({ kind: 'screen', follower: 'f' })
    expect(arrowCentre(rig, NAME)).toBeUndefined()
  })
})
