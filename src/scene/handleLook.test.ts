import { OrthographicCamera, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { pixelsPerMetre } from './handleLook'

describe('pixelsPerMetre', () => {
  it('is the zoom on an orthographic camera whose frustum is the canvas in pixels, at any depth', () => {
    // As the Plan rig sets it: a frustum the canvas's size in pixels, the zoom in pixels per metre.
    const camera = new OrthographicCamera(-400, 400, 600, -600, 0.1, 400)
    camera.zoom = 38
    camera.updateProjectionMatrix()
    expect(pixelsPerMetre(camera, 1200, 60)).toBeCloseTo(38, 6)
    expect(pixelsPerMetre(camera, 1200, 5)).toBeCloseTo(38, 6)
  })

  it('falls with depth on a perspective camera', () => {
    const camera = new PerspectiveCamera(35, 1, 0.1, 400)
    camera.updateProjectionMatrix()
    const near = pixelsPerMetre(camera, 1000, 10)
    expect(pixelsPerMetre(camera, 1000, 20)).toBeCloseTo(near / 2, 6)
    // 1000 px over the height the view spans at 10 m: 2 * 10 * tan(17.5 deg)
    expect(near).toBeCloseTo(1000 / (2 * 10 * Math.tan((17.5 * Math.PI) / 180)), 6)
  })
})
