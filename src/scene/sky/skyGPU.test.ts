// The WebGPU trial's sky (ROADMAP B4): the node sky is made and pointed without a GPU, as WebGL's Sky is.
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { WEBGPU_SKY } from './skyGPU'

describe('WEBGPU_SKY', () => {
  it("points the node sky's sun", () => {
    const sky = WEBGPU_SKY.createSky()
    sky.setSun(new Vector3(0.2, 0.5, -0.8))
    expect((sky.mesh as unknown as { sunPosition: { value: Vector3 } }).sunPosition.value.toArray()).toEqual([0.2, 0.5, -0.8])
    sky.dispose()
  })

  it("keeps the clouds still, as WebGL's Sky does", () => {
    const sky = WEBGPU_SKY.createSky()
    expect((sky.mesh as unknown as { cloudSpeed: { value: number } }).cloudSpeed.value).toBe(0)
    sky.dispose()
  })
})
