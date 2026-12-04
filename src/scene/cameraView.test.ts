import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import {
  initialTopDown,
  MIN_POLAR,
  START_VIEW,
  stepTopDown,
  TOP_POLAR,
  TRANSITION_SECONDS,
  type CameraView,
  type TopDownState,
} from './cameraView'

const home: CameraView = { radius: 30, polar: 1, azimuth: 0.4, target: new Vector3(2, 0, -1) }

/** Feeds the machine the way the frame loop does, keeping track of the camera. */
function camera(start: CameraView, state: TopDownState = initialTopDown) {
  let view = start
  return {
    get view() {
      return view
    },
    run(topDown: boolean, seconds: number) {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        const next = stepTopDown(state, topDown, view, 1 / 60)
        state = next.state
        view = next.view ?? view
      }
    },
  }
}
const done = TRANSITION_SECONDS + 0.1
const expectView = (actual: CameraView, wanted: CameraView) => {
  expect(actual.polar).toBeCloseTo(wanted.polar)
  expect(actual.azimuth).toBeCloseTo(wanted.azimuth)
  expect(actual.radius).toBeCloseTo(wanted.radius)
  expect(actual.target.distanceTo(wanted.target)).toBeLessThan(1e-6)
}

describe('stepTopDown', () => {
  it('does nothing until the toggle changes', () => {
    const next = stepTopDown(initialTopDown, false, home, 1 / 60)
    expect(next.view).toBeNull()
    expect(next.settled).toBe(false)
  })

  it('goes down, back, down and back to the saved view', () => {
    const cam = camera(home)
    for (let round = 0; round < 2; round++) {
      cam.run(true, done)
      expect(cam.view.polar).toBeCloseTo(TOP_POLAR)
      cam.run(false, done)
      expectView(cam.view, home)
    }
  })

  it('keeps the first saved view when T is pressed mid-transition', () => {
    const cam = camera(home)
    cam.run(true, 0.2)
    cam.run(false, 0.2)
    cam.run(true, 0.2)
    cam.run(false, done)
    expectView(cam.view, home)
  })

  it('settles exactly once per completed move', () => {
    let state = initialTopDown
    let settled = 0
    for (let i = 0; i < 90; i++) {
      const next = stepTopDown(state, true, home, 1 / 60)
      state = next.state
      if (next.settled) settled++
    }
    expect(settled).toBe(1)
  })

  it('never saves a top-down view, so it can always come back up', () => {
    // A rig that starts out already looking down, as after a remount.
    const cam = camera({ ...home, polar: TOP_POLAR })
    cam.run(true, done)
    cam.run(false, done)
    expectView(cam.view, START_VIEW)
    expect(cam.view.polar).toBeGreaterThan(MIN_POLAR)
  })
})
