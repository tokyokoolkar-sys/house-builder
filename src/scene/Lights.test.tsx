import { act } from 'react'
import { Color, HemisphereLight } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CameraMode } from '../core/types'
import { useUI } from '../core/ui'
import { mountRig, type RigRoot } from './camera/rigHarness'
import { GRASS, HEMI_INTENSITY, INDOOR_GROUND, Lights, SKY } from './Lights'

let rig: RigRoot

beforeEach(async () => {
  useUI.setState({ cameraMode: 'orbit' })
  rig = await mountRig(<Lights />)
})
afterEach(async () => {
  await rig.unmount()
  useUI.setState({ cameraMode: 'orbit' })
})

function hemisphere(): HemisphereLight {
  let found: HemisphereLight | null = null
  rig.state().scene.traverse((o) => {
    if (o instanceof HemisphereLight) found = o
  })
  if (!found) throw new Error('no hemisphere light')
  return found
}
const hex = (c: Color) => `#${c.getHexString()}`
const setMode = (mode: CameraMode) => act(async () => useUI.setState({ cameraMode: mode }))

describe('the fill light', () => {
  it.each<CameraMode>(['orbit', 'plan', 'elevation'])('is sky over grass in %s, as signed off', async (mode) => {
    await setMode(mode)
    const light = hemisphere()
    expect(hex(light.color)).toBe(SKY)
    expect(hex(light.groundColor)).toBe(GRASS)
    expect(GRASS).toBe('#7f8a62')
    expect(light.intensity).toBe(HEMI_INTENSITY)
  })

  it('takes a plaster-in-shade ground while walking, and gives the grass back after', async () => {
    await setMode('walk')
    let light = hemisphere()
    expect(hex(light.groundColor)).toBe(INDOOR_GROUND)
    expect(hex(light.color)).toBe(SKY)
    expect(light.intensity).toBe(HEMI_INTENSITY)
    // Warm and neutral: red over green over blue, with no green cast.
    const { r, g, b } = light.groundColor
    expect(r).toBeGreaterThan(g)
    expect(g).toBeGreaterThan(b)
    await setMode('orbit')
    light = hemisphere()
    expect(hex(light.groundColor)).toBe(GRASS)
  })
})
