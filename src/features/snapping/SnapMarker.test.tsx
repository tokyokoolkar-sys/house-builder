// v42 S5: the marker's white shapes each have a dark outline under them, so they read on a light wall top.
import { Color, Mesh, MeshBasicMaterial, type Object3D } from 'three'
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { HANDLE_COLOR } from '../../core/constants'
import { mountScene, type Rig } from '../walls/testRig'
import { useSnapMark } from './markStore'
import { SnapMarker } from './SnapMarker'

let rig: Rig | undefined
afterEach(async () => {
  await act(async () => useSnapMark.getState().show(null))
  await rig?.unmount()
  rig = undefined
})

const colour = (o: Object3D) => '#' + ((o as Mesh).material as MeshBasicMaterial).color.getHexString()

describe('SnapMarker', () => {
  it('draws a wall end as a white dot over a larger dark one', async () => {
    rig = await mountScene(<SnapMarker />)
    await act(async () => useSnapMark.getState().show({ at: { x: 1, z: 2 }, mark: 'end', y: 0 }))
    const meshes = rig.find((o): o is Mesh => o instanceof Mesh && o.type === 'Mesh' && o.renderOrder > 0).sort((a, b) => a.renderOrder - b.renderOrder)
    expect(meshes.map((m) => [m.renderOrder, colour(m)])).toEqual([
      [19, '#3a3632'],
      [20, '#' + new Color(HANDLE_COLOR).getHexString()],
    ])
  })

  it('draws a wall line twice, the dark outline first and wider', async () => {
    rig = await mountScene(<SnapMarker />)
    await act(async () =>
      useSnapMark.getState().show({ at: { x: 1, z: 0 }, mark: 'line', line: [{ x: 0, z: 0 }, { x: 4, z: 0 }], free: true, y: 0 }),
    )
    const lines = rig.find((o): o is Mesh => o.type === 'Line2').sort((a, b) => a.renderOrder - b.renderOrder)
    expect(lines.map((l) => [l.renderOrder, (l.material as unknown as { linewidth: number }).linewidth])).toEqual([
      [19, 5],
      [20, 2],
    ])
  })
})
