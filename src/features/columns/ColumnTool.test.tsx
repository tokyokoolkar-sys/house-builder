// SPEC v57 rules 8 and 9 for the column in the hand: what one sees before the click is what the click places.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Mesh, MeshStandardMaterial } from 'three'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { groundSubscribers } from '../../scene/groundPointer'
import { mountScene, type Rig } from '../walls/testRig'
import { CAP_TOAST, CATALOG_CAP, textureIds } from '../catalog/catalogRules'
import { ColumnTool } from './ColumnTool'

let rig: Rig
const columns = () => Object.values(useHouse.getState().doc.columns)
const ghost = () => rig.find((object): object is Mesh => object.name === 'column-ghost')[0] as Mesh | undefined

const event = (at: Vec2) => ({ point: at, delta: 0, button: 0, pointerId: 1, nativeEvent: { ctrlKey: false, pointerId: 1, pointerType: 'mouse' }, stopPropagation: () => {} }) as never
async function move(at: Vec2) {
  await act(async () => {
    useUI.setState({ pointerWorld: { ...at, y: 0 } as never })
    for (const { point, handlers } of groundSubscribers) {
      point.current = at
      handlers.current.onMove?.(at, event(at))
    }
  })
  await rig.frame()
}
async function click(at: Vec2) {
  await act(async () => {
    for (const { handlers } of groundSubscribers) handlers.current.onClick?.(at, event(at))
  })
  await rig.frame()
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'column', activeLevelId: GROUND_LEVEL_ID, cutaway: 'up', columnSettings: { section: 'round', width: 0.3, height: 2.5, finish: { kind: 'wood', color: '#336655' } } })
  rig = await mountScene(<ColumnTool />)
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('the column before the click', () => {
  it('is the one that comes: section, size, finish and place', async () => {
    await move({ x: 1, z: 1 })
    const shown = ghost()!
    expect((shown.material as MeshStandardMaterial).color.getHexString()).toBe('336655')
    shown.geometry.computeBoundingBox()
    const { min, max } = shown.geometry.boundingBox!
    await click({ x: 1, z: 1 })
    expect(columns()).toMatchObject([{ section: 'round', width: 0.3, height: 2.5, finish: { kind: 'wood', color: '#336655' }, at: { x: shown.position.x, z: shown.position.z } }])
    expect(max.y - min.y).toBeCloseTo(2.5, 6)
    expect(max.x - min.x).toBeCloseTo(0.3, 6)
  })

  // v57 (SPEC v57 rule 9): what is remembered does not take the house past its textures (v40 rule 4).
  it('comes without its texture where the house has as many as it can hold, which is said once', async () => {
    const texture = (id: string) => ({ id, scale: 1, turn: 0 as const })
    const doc = emptyDoc()
    for (let i = 0; i < CATALOG_CAP; i++) doc.columns[i] = { id: `${i}`, levelId: GROUND_LEVEL_ID, at: { x: i - 8, z: -8 }, section: 'round', width: 0.2, height: 2, finish: { kind: 'wood', color: '#336655', texture: texture(`full_${i}`) } }
    await act(async () => {
      useHouse.getState().load(doc)
      useUI.setState((s) => ({ toasts: [], columnSettings: { ...s.columnSettings, finish: { kind: 'wood', color: '#336655', texture: texture('one_more') } } }))
    })
    const said = () => useUI.getState().toasts.map(({ message }) => message)
    const last = () => columns().at(-1)!.finish
    for (const x of [1, 3]) {
      await move({ x, z: 1 })
      await click({ x, z: 1 })
      expect(last()).toEqual({ kind: 'wood', color: '#336655' })
      expect(said()).toEqual([CAP_TOAST])
    }
    expect(textureIds(useHouse.getState().doc)).toHaveLength(CATALOG_CAP)
    // It is remembered all the same, and one the house uses already is no other.
    expect(useUI.getState().columnSettings.finish.texture).toEqual(texture('one_more'))
    await act(async () => useHouse.getState().commit('Delete column', (draft) => void delete draft.columns[0]))
    await click({ x: 5, z: 1 })
    await click({ x: 7, z: 1 })
    expect(columns().slice(-2).map(({ finish }) => finish.texture)).toEqual([texture('one_more'), texture('one_more')])
  })

  it('is not drawn over the one just placed until the pointer has left it, and a second click there places none', async () => {
    await move({ x: 1, z: 1 })
    await click({ x: 1, z: 1 })
    await move({ x: 1, z: 1 })
    expect(ghost()).toBeUndefined()
    await click({ x: 1, z: 1 })
    expect(columns()).toHaveLength(1)
    await move({ x: 3, z: 1 })
    expect(ghost()).toBeDefined()
    // It was left: from now on it is as any other that stands there.
    await move({ x: 1, z: 1 })
    expect(ghost()).toBeDefined()
  })
})
