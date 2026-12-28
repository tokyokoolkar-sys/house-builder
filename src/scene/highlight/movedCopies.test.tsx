// Many copies in one mesh have a bound of their own, which three works out once and keeps. By an old one they went missing
// at the picture's edge, and an outline would leave them out of what stands in front of it (outlineOver.ts).
import { act } from 'react'
import { InstancedMesh, Sphere } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { RepeatLayer } from '../../features/repeat/RepeatLayer'
import { RoofBeams } from '../../features/roofs/RoofBeams'
import { newShape } from '../../features/shapes/shapeRules'
import { docWith } from '../../features/walls/testDocs'
import { mountScene } from '../../features/walls/testRig'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

function doc(): HouseDoc {
  const d = docWith({ n: [0, 0, 6, 0], e: [6, 0, 6, 4], s: [6, 4, 0, 4], w: [0, 4, 0, 0] })
  d.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 0 }, section: 'square', width: 0.1, height: 3, finish: { kind: 'metal', color: 'charcoal' } }
  d.repeats.r = { id: 'r', members: [{ kind: 'column', id: 'c' }], along: { x: 1, y: 0, z: 0 }, count: 4 }
  d.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: [{ x: 0, z: 0 }, { x: 6, z: 0 }, { x: 6, z: 4 }, { x: 0, z: 4 }],
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0, 0, 0, 0],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.ends(false),
    beams: { spacing: 0.6, size: 0.08, finish: { kind: 'wood', color: 'sand' } },
  }
  return d
}

describe("the bound of a mesh's copies", () => {
  it.each([
    ['a repeated column made wider', <RepeatLayer key="r" />, (d: HouseDoc): void => void (d.columns.c.width = 1.5)],
    ['a repeat with a longer step', <RepeatLayer key="r" />, (d: HouseDoc): void => void (d.repeats.r.along = { x: 3, y: 0, z: 0 })],
    ['the beams of a roof made steeper', <RoofBeams key="b" />, (d: HouseDoc): void => void Object.assign(d.roofs.r, { pitchDeg: 50, pitchDegB: 50 })],
  ] as const)('goes with %s', async (_, layer, change) => {
    useHouse.getState().load(doc())
    useUI.setState({ tool: 'select', activeLevelId: 'ground' })
    const rig = await mountScene(layer)
    const copies = () => rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)[0]
    const mesh = copies()
    // As three does the first time it draws them.
    if (mesh.boundingSphere === null) mesh.computeBoundingSphere()
    const before = mesh.boundingSphere!.clone()
    await act(async () => useHouse.getState().commit('Change', change))
    const kept = copies().boundingSphere?.clone() ?? null
    copies().computeBoundingSphere()
    const now = copies().boundingSphere as Sphere
    expect(now.equals(before)).toBe(false)
    // None yet is as good: three works it out when it draws them.
    if (kept) expect([kept.center.distanceTo(now.center), kept.radius - now.radius].map((v) => Math.abs(v) < 1e-9)).toEqual([true, true])
    await rig.unmount()
  })
})

// A mesh that comes back into the picture is a new one, with every copy at the lot's middle until its places are written.
describe('copies drawn again after a while out of the picture', () => {
  const upstairs = (): HouseDoc => {
    const d = doc()
    d.levels.push({ id: 'up', height: 3 })
    d.columns.c.levelId = d.roofs.r.levelId = 'up'
    d.shapes.s = newShape('s', 'up', 'box', 'solid', { x: 1, z: 1 })
    d.repeats.r.members.push({ kind: 'shape', id: 's' })
    return d
  }
  const levelBelow = [() => useUI.setState({ activeLevelId: 'ground' }), () => useUI.setState({ activeLevelId: 'up' })]
  const plan = [() => useUI.setState({ cameraMode: 'plan' }), () => useUI.setState({ cameraMode: 'orbit' })]
  it.each([
    ['a repeated column and shape, the storey below in hand', <RepeatLayer key="r" />, 2, levelBelow],
    ['the beams of a roof, the storey below in hand', <RoofBeams key="b" />, 1, levelBelow],
    ['the beams of a roof, in Plan', <RoofBeams key="b" />, 1, plan],
  ] as const)('stand where they stood: %s', async (_, layer, count, [away, back]) => {
    useHouse.getState().load(upstairs())
    useUI.setState({ tool: 'select', activeLevelId: 'up', cameraMode: 'orbit' })
    const rig = await mountScene(layer)
    const meshes = () => rig.find((o): o is InstancedMesh => o instanceof InstancedMesh)
    const places = () => meshes().map((mesh) => [...mesh.instanceMatrix.array])
    const before = places()
    expect(before).toHaveLength(count)
    await act(async () => away())
    expect(meshes()).toEqual([])
    await act(async () => back())
    expect(places()).toEqual(before)
    await rig.unmount()
  })
})
