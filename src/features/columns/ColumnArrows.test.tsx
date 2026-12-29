// The column's height and width arrows: where they stand, and what a drag asks for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLUMN_HEIGHT_MIN, COLUMN_WIDTH_MAX, GROUND_LEVEL_ID, PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { arrowCentre, dragArrow, sideView } from '../../scene/arrowTestKit'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig } from '../walls/testRig'
import { ColumnArrows } from './ColumnArrows'
import { useColumnDrag } from './columnDrag'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const column = () => useHouse.getState().doc.columns.c

async function open(change: (doc: HouseDoc) => void = () => {}) {
  const doc = emptyDoc()
  doc.columns.c = {
    id: 'c',
    levelId: GROUND_LEVEL_ID,
    at: { x: 0, z: 0 },
    section: 'square',
    width: 0.2,
    height: 3,
    finish: { kind: 'painted', color: '#f6f1e7' },
  } as never
  change(doc)
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', activeLevelId: GROUND_LEVEL_ID, selection: { kind: 'column', id: 'c' }, toasts: [] })
  rig = await mountScene(<ColumnArrows columns={[column()]} />)
  sideView(rig)
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  useColumnDrag.setState({ drag: null })
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

// v57 (SPEC v57 rule 16): how high the column stands, by the card's own rules.
describe('the arrow for where the column stands', () => {
  it('is beside its foot, clear of the one on its top seen from above', async () => {
    await open()
    expect(arrowCentre(rig, 'stands')?.map((v) => Number(v.toFixed(6)))).toEqual([-0.4, 0.65, 0])
  })

  it('lifts the column in steps of 5 cm, shortened under its ceiling as the card does, in one undo step', async () => {
    await open()
    const [x, y, z] = arrowCentre(rig, 'stands')!
    await rig.send('Down', [x, y, z], 1)
    await rig.send('Move', [x, y + 1.02, z], 1)
    // It is drawn as it will be, and its arrows go with it.
    expect(useColumnDrag.getState().drag?.column).toMatchObject({ base: 1, height: 2 })
    expect(arrowCentre(rig, 'stands')?.[1]).toBeCloseTo(y + 1, 6)
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    expect(column()).toMatchObject({ base: 1, height: 2 })
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Stands at'])
    useHouse.getState().undo()
    expect([column().base, column().height]).toEqual([undefined, 3])
  })

  it('stops at the highest platform and at the floor', async () => {
    await open()
    await dragArrow(rig, 'stands', [[0, 1, 0], [0, 2, 0]])
    expect(column().base).toBe(PLATFORM_HEIGHT_MAX)
    useHouse.getState().undo()
    await dragArrow(rig, 'stands', [[0, -1, 0]])
    expect(column().base).toBeUndefined()
    expect(useHouse.getState().past).toHaveLength(0)
  })

  it('stops where there is no room for the column under the ceiling, and says so once', async () => {
    await open((doc) => void (doc.levels[0].height = COLUMN_HEIGHT_MIN + 0.5))
    await dragArrow(rig, 'stands', Array.from({ length: 12 }, (_, i): [number, number, number] => [0, (i + 1) / 10, 0]))
    expect(column()).toMatchObject({ base: 0.5, height: COLUMN_HEIGHT_MIN })
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['No room for the column under the ceiling'])
  })

  it('is not there on a hidden or locked column, or on one another part makes', async () => {
    for (const change of [{ hidden: true }, { locked: true }]) {
      await open((doc) => void Object.assign(doc.columns.c, change))
      expect([arrowCentre(rig, 'stands'), arrowCentre(rig, 'height')]).toEqual([undefined, undefined])
      await rig.unmount()
    }
    // The card leaves "Stands at" out of a follower's column as well.
    rig = await mountScene(<ColumnArrows columns={[{ ...column(), locked: undefined, follower: 'f' }]} />)
    expect([arrowCentre(rig, 'stands'), arrowCentre(rig, 'height')]).toEqual([undefined, undefined])
  })

  it('goes by steps of 5 cm with Shift or Alt too, as the card’s field does', async () => {
    await open()
    const from = arrowCentre(rig, 'stands')!
    await rig.send('Down', from, 1)
    await rig.send('Move', [from[0], from[1] + 1.02, from[2]], 1, false, true)
    expect(useColumnDrag.getState().drag?.column.base).toBe(1)
  })

  it('waits where the column is too small on screen for all three; the two that were always there stay', async () => {
    await open()
    rig.camera().position.set(0, 1.5, 120)
    rig.camera().updateMatrixWorld()
    await rig.frame()
    const shown = (name: string) => {
      let drawn = true
      for (let o = rig.find((one): one is typeof one => one.name === `arrow:${name}`)[0]; o; o = o.parent!) drawn &&= o.visible
      return drawn
    }
    expect([shown('height'), shown('width'), shown('stands')]).toEqual([true, true, false])
  })

  it('commits nothing when it is let go where it began', async () => {
    await open()
    await dragArrow(rig, 'stands', [[0, 0.5, 0], [0, 0, 0]])
    expect(column().height).toBe(3)
    expect(useHouse.getState().past).toHaveLength(0)
  })
})

describe('ColumnArrows', () => {
  it('has a height arrow on top and a width arrow on the side', async () => {
    await open()
    expect(arrowCentre(rig, 'height')).toEqual([0, 3.5, 0])
    // The width arrow starts at the +x face, half its length (0.5 m) out, at half the height.
    expect(arrowCentre(rig, 'width')?.map((v) => Number(v.toFixed(6)))).toEqual([0.6, 1.5, 0])
  })

  it('raises the column, snapped, in one commit', async () => {
    await open()
    await dragArrow(rig, 'height', [[0, 0.8, 0], [0, 1.02, 0]])
    expect(column().height).toBe(4)
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('grows the width by twice the pull, the centre fixed', async () => {
    await open()
    await dragArrow(rig, 'width', [[1.5, 0, 0], [0.1, 0, 0]])
    // Pulled 0.1 m out: 0.2 + 2 * 0.1.
    expect(column().width).toBeCloseTo(0.4)
    expect(column().at).toEqual({ x: 0, z: 0 })
  })

  it('stops at the widest column', async () => {
    await open()
    await dragArrow(rig, 'width', [[1.5, 0, 0], [0.5, 0, 0]])
    expect(column().width).toBe(COLUMN_WIDTH_MAX)
  })

  it('shows the dragged column while held and nothing once released', async () => {
    await open()
    await rig.send('Down', arrowCentre(rig, 'height')!, 1)
    await rig.send('Move', [0, 4.6, 0], 1)
    expect(useColumnDrag.getState().drag?.column.height).toBeGreaterThan(3)
    await rig.send('Up', [0, 4.6, 0])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    expect(useColumnDrag.getState().drag).toBeNull()
  })
})
