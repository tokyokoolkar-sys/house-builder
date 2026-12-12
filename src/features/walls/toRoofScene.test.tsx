// An "up to roof" wall as drawn in the scene (SPEC v15 rules 17, 20), and its card.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { roofSurfaceAt } from '../roofs/surface'
import { SelectedWallOptions } from './WallOptions'
import { at, docWith } from './testDocs'
import { isMesh, mountScene, worldBox, type Rig } from './testRig'
import { WallsLayer } from './WallsLayer'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

function house(): HouseDoc {
  const doc = docWith({ s: [0, 0, 4, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] })
  const nodes = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  return doc
}

/** A server render reads each store's first state, so the current one is poured into it (as WallOptions.test does). */
function html(): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<SelectedWallOptions />)
  restore.forEach((undo) => undo())
  return markup
}

let rig: Rig | null = null
afterEach(async () => {
  await rig?.unmount()
  rig = null
})

describe('an "up to roof" wall in the scene', () => {
  const highest = async (doc: HouseDoc) => {
    useHouse.getState().load(doc)
    useUI.setState({ cutaway: 'off', cameraMode: 'orbit' } as never)
    rig = await mountScene(<WallsLayer />)
    const tops = rig.find(isMesh).map((mesh) => worldBox(mesh).max.y)
    await rig.unmount()
    rig = null
    return Math.max(...tops)
  }

  it('rises to the gable’s underside at the ridge; off, it keeps its own height', async () => {
    const doc = house()
    expect(await highest(doc)).toBeCloseTo(WALL_HEIGHT, 5)
    doc.walls.e.toRoof = true
    const ridge = roofSurfaceAt(doc, doc.roofs.r, at(4, 1.5))!.under
    expect(Math.abs((await highest(doc)) - ridge)).toBeLessThan(0.001)
  })
})

describe('the wall card’s "Up to roof"', () => {
  it('shows under a pitched roof, pressed while on', () => {
    const doc = house()
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', selection: { kind: 'wall', id: 'e' } } as never)
    expect(html()).toMatch(/aria-pressed="false"[^>]*>Up to roof</)
    doc.walls.e.toRoof = true
    useHouse.getState().load(doc)
    useUI.setState({ selection: { kind: 'wall', id: 'e' } } as never)
    expect(html()).toMatch(/aria-pressed="true"[^>]*>Up to roof</)
  })

  it('is not there without a roof over the wall', () => {
    const doc = house()
    delete doc.roofs.r
    useHouse.getState().load(doc)
    useUI.setState({ tool: 'select', selection: { kind: 'wall', id: 'e' } } as never)
    expect(html()).not.toContain('Up to roof')
  })
})
