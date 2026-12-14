// v34 (SPEC v34 rule 9): the placement ghost is drawn with the glass unit the opening will get.
import { act } from 'react'
import type { Mesh, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { cancelPlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { GlassUnit, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { mountScene, type Rig } from '../walls/testRig'
import { useOpeningGhost } from './ghostStore'
import { holdGlass, useHeldGlass } from './heldGlass'
import { FIRST_UNIT, rememberUnit, useLastUnit } from './lastUnit'
import { OpeningGhost } from './OpeningGhost'
import { SPACER_WIDTH } from './openingModel'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | undefined

/** A 10 m wall, with a window of this unit at 2 m. */
function house(unit?: GlassUnit): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 10, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'w',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    ...(unit ? { unit } : {}),
  }
  return doc
}

const isMesh = (o: Object3D): o is Mesh => (o as Mesh).isMesh === true
/** The depth across the wall of each of the ghost's meshes, millimetres, smallest first. */
async function ghostDepths(): Promise<number[]> {
  await rig?.unmount()
  rig = await mountScene(<OpeningGhost />)
  const ghost = rig.find((o): o is Object3D => o.name === 'opening-ghost')[0]
  expect(ghost).toBeDefined()
  const depths: number[] = []
  ghost.traverse((o) => {
    if (!isMesh(o)) return
    o.geometry.computeBoundingBox()
    const box = o.geometry.boundingBox!
    depths.push(Math.round((box.max.z - box.min.z) * 1000))
  })
  return depths.sort((a, b) => a - b)
}
/** How many of the ghost's parts are a spacer: 16 mm deep (a Double's or Triple's gap). */
const spacers = (depths: number[]) => depths.filter((d) => d === 16).length

beforeEach(async () => {
  cancelPlacing()
  useHeldGlass.setState({ glass: null, glazing: null, unit: null, unitFor: null })
  useLastUnit.setState({ unit: FIRST_UNIT })
  useUI.setState({ tool: 'opening', selection: null, selected: [], activeLevelId: 'ground', toasts: [] })
  useUI.getState().setOpeningPreset('windowSmall')
  await act(async () => useHouse.getState().load(house()))
})

afterEach(async () => {
  await rig?.unmount()
  rig = undefined
  await act(async () => useOpeningGhost.getState().hide())
})

describe('the ghost and the glass unit (SPEC v34 rule 9)', () => {
  it('draws a new window with the last pick: Double first, Thin with no spacer', async () => {
    expect(SPACER_WIDTH).toBe(0.01)
    await act(async () => useOpeningGhost.getState().show({ wallId: 'w', offset: 6, movingId: null }))
    expect(spacers(await ghostDepths())).toBe(1)
    await act(async () => rememberUnit({ kind: 'triple' }))
    expect(spacers(await ghostDepths())).toBe(2)
    await act(async () => rememberUnit({ kind: 'thin' }))
    expect(spacers(await ghostDepths())).toBe(0)
  })

  it("draws a held window's unit over the last pick", async () => {
    await act(async () => holdGlass(null, null, { kind: 'triple' }))
    await act(async () => useOpeningGhost.getState().show({ wallId: 'w', offset: 6, movingId: null }))
    expect(spacers(await ghostDepths())).toBe(2)
  })

  it('draws a moved opening with its own unit', async () => {
    await act(async () => useHouse.getState().load(house({ kind: 'triple' })))
    await act(async () => rememberUnit({ kind: 'thin' }))
    await act(async () => useOpeningGhost.getState().show({ wallId: 'w', offset: 6, movingId: 'x' }))
    expect(spacers(await ghostDepths())).toBe(2)
  })
})
