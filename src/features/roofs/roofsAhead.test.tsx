// The roofs whose shaders are made ahead: each piece draws what it is there for.
import { act, type FC } from 'react'
import type { Mesh, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROOF_PITCH_DEFAULT, ROOF_PITCH_MAX, ROOF_PITCH_MIN } from '../../core/constants'
import { useUI } from '../../core/ui'
import { mountScene, type Rig } from '../walls/testRig'
import { ROOFS_AHEAD } from './RoofsAhead'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

let rig: Rig | null = null
beforeEach(() => void vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  act(() => useUI.setState({ roofPitchDeg: ROOF_PITCH_DEFAULT, roofPitchDegB: ROOF_PITCH_DEFAULT, roofRidgeAlongFirstEdge: true }))
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const drawn = async (Piece: FC) => {
  rig = await mountScene(<Piece />)
  const meshes = rig.find((o): o is Object3D => (o as Mesh).isMesh).length
  await rig.unmount()
  rig = null
  return meshes
}

describe('the roofs made ahead', () => {
  const [held, , stands, , , , heldDormer, standsDormer] = ROOFS_AHEAD

  // What the tool is set to is the user's: a dormer that no longer fits its roof is not drawn, and has no shaders ahead.
  it.each([
    ['as the tool begins', ROOF_PITCH_DEFAULT, true],
    ['with the tool at its flattest', ROOF_PITCH_MIN, true],
    ['with the tool at its steepest', ROOF_PITCH_MAX, true],
    ['with the ridge turned', ROOF_PITCH_DEFAULT, false],
  ])('draw their dormer, held and standing, %s', async (_, pitch, along) => {
    const said = vi.spyOn(console, 'warn').mockImplementation(() => {})
    useUI.setState({ roofPitchDeg: pitch, roofPitchDegB: pitch, roofRidgeAlongFirstEdge: along })
    const parts = [(await drawn(heldDormer)) - (await drawn(held)), (await drawn(standsDormer)) - (await drawn(stands))]
    expect(parts.every((more) => more >= 4), `${parts} more meshes`).toBe(true)
    expect(said.mock.calls.filter(([line]) => /does not fit/.test(String(line)))).toEqual([])  })
})
