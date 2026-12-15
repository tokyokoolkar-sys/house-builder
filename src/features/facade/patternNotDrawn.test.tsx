// v36 phase A (SPEC v36): a pattern facade and a screen railing are data only, drawn and walked by later tracks.
import type { ReactNode } from 'react'
import { Mesh } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPattern } from '../../core/facadePattern'
import { useHouse } from '../../core/store'
import type { Facade, HouseDoc, Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { meetings } from '../../scene/walk/meets'
import { RailingMeshes } from '../railings/RailingMeshes'
import { railingBoxes, railingWalls } from '../railings/railingGeometry'
import { docWith } from '../walls/testDocs'
import { mountScene } from '../walls/testRig'
import { FacadeLayer } from './FacadeLayer'
import { facadeMembers, facadeWalkerBoxes } from './facadeGeometry'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

const finish = { kind: 'painted' as const, color: 'chalk' as const }
const pattern: Facade = { kind: 'pattern', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern: defaultPattern() }
const screen: Railing = { id: 'r', levelId: 'ground', nodes: [{ x: 0, z: 2 }, { x: 3, z: 2 }], kind: 'screen', height: 3, finish: { kind: 'metal', color: 'ink' }, facade: pattern }

/** A 4 m wall with a pattern on both faces, and a screen railing. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  doc.walls.w.facade = { left: pattern, right: pattern }
  doc.railings.r = screen
  return doc
}
/** The same house with neither. */
const bare = (): HouseDoc => docWith({ w: [0, 0, 4, 0] })

describe('a pattern facade and a screen are not drawn or walked yet', () => {
  it('a pattern gives no members and no walker boxes', () => {
    const doc = house()
    expect(facadeMembers(doc, doc.walls.w, 'left')).toEqual([])
    expect(facadeWalkerBoxes(doc, doc.walls.w, 'right')).toEqual([])
  })

  it('a screen has no boxes and no walls for the walker', () => {
    expect(railingBoxes(screen)).toEqual([])
    expect(railingWalls(screen.nodes, 'screen')).toEqual([])
  })

  it('the walker meets nothing more for them', () => {
    expect(meetings(house()).blockers.length).toBe(meetings(bare()).blockers.length)
  })
})

describe('as drawn', () => {
  beforeEach(() => useUI.setState({ tool: 'select', activeLevelId: 'ground' }))

  /** How many meshes the layer draws for this house (the rig's ground catcher among them). */
  async function meshesOf(doc: HouseDoc, layer: ReactNode): Promise<number> {
    useHouse.getState().load(doc)
    const rig = await mountScene(layer)
    const count = rig.find((o): o is Mesh => o instanceof Mesh).length
    await rig.unmount()
    return count
  }

  it('a wall with a pattern on both faces adds no meshes, where boards do', async () => {
    const none = await meshesOf(bare(), <FacadeLayer />)
    expect(await meshesOf(house(), <FacadeLayer />)).toBe(none)
    const boarded = bare()
    boarded.walls.w.facade = { left: { ...pattern, kind: 'boards', pattern: undefined } }
    expect(await meshesOf(boarded, <FacadeLayer />)).toBeGreaterThan(none)
  })

  it('a screen railing adds no meshes, where bars do', async () => {
    const none = await meshesOf(bare(), <RailingMeshes />)
    expect(await meshesOf(house(), <RailingMeshes />)).toBe(none)
    const barred = bare()
    barred.railings.r = { ...screen, kind: 'bars', height: 1 }
    expect(await meshesOf(barred, <RailingMeshes />)).toBeGreaterThan(none)
  })
})
