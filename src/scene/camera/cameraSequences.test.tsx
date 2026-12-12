// v14: random runs of camera switches, keys and moves. After each step the camera is the right one for the mode,
// and Orbit is back exactly where it was left (moved only by the run's own orbit moves).
import { act } from 'react'
import { OrthographicCamera, PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { chooseCameraMode, togglePlan } from '../../features/view/cameraMode'
import { enterView, leaveView } from '../../features/view/view'
import { CameraRig } from '../CameraRig'
import { resetOrbitMemory } from './orthoRig'
import { controlsOf, mountRig, type RigRoot } from './rigHarness'

let rig: RigRoot
beforeEach(async () => {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 3 })
  useHouse.getState().load(doc)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', viewing: null, cutaway: 'up' })
  resetOrbitMemory()
  rig = await mountRig(<CameraRig />)
  await rig.run(0.1)
  const controls = controlsOf(rig.state())
  controls.target.set(2, 0, 1)
  rig.state().camera.position.set(12, 14, 15)
  controls.update()
})
afterEach(async () => {
  await rig.unmount()
  useUI.setState({ cameraMode: 'orbit', viewing: null })
})

/** A small seeded random source, so every run is the same. */
function lcg(seed: number) {
  let s = seed
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

describe('random camera sequences', () => {
  for (let seed = 1; seed <= 40; seed++) {
    it(`seed ${seed}`, async () => {
      const rnd = lcg(seed)
      const orbitCam = rig.state().camera as PerspectiveCamera
      const near0 = orbitCam.near
      let rec = { offset: orbitCam.position.clone().sub(controlsOf(rig.state()).target), target: controlsOf(rig.state()).target.clone() }
      const log: string[] = []
      for (let step = 0; step < 16; step++) {
        const ui = useUI.getState()
        const r = rnd()
        let action: string
        if (r < 0.15) action = 'orbit'
        else if (r < 0.3) action = 'plan'
        else if (r < 0.42) action = 'elevation'
        else if (r < 0.56) action = 'walk'
        else if (r < 0.66) action = 'T'
        else if (r < 0.76) action = 'leave'
        else if (r < 0.84) action = ui.cameraMode === 'plan' && !ui.viewing ? 'V' : 'orbitmove'
        else if (r < 0.92) action = ui.cameraMode === 'plan' && !ui.viewing ? 'level' : 'planpan'
        else action = 'orbitmove'
        log.push(action)
        await act(async () => {
          if (action === 'orbit' || action === 'plan' || action === 'elevation' || action === 'walk') chooseCameraMode(action)
          else if (action === 'T') togglePlan()
          else if (action === 'leave') leaveView()
          else if (action === 'V') enterView()
          else if (action === 'level') useUI.getState().setActiveLevel(useUI.getState().activeLevelId === 'l1' ? 'ground' : 'l1')
        })
        if (action === 'orbitmove' && useUI.getState().cameraMode === 'orbit' && !useUI.getState().viewing) {
          const c = controlsOf(rig.state())
          c.target.x += 1
          rig.state().camera.position.x += 1
          c.update()
          rec.target.x += 1
        }
        if (action === 'planpan' && useUI.getState().cameraMode === 'plan') {
          const c = controlsOf(rig.state())
          c.target.z += 1
          rig.state().camera.position.z += 1
          c.update()
        }
        await rig.run(0.1)
        const s = useUI.getState()
        const st = rig.state()
        const ctx = `${seed}: ${log.join(' ')} -> ${s.cameraMode}`
        if (s.cameraMode === 'orbit') {
          expect(st.camera, ctx).toBe(orbitCam)
          expect(orbitCam.fov, ctx).toBe(35)
          expect(orbitCam.near, ctx).toBe(near0)
          expect(controlsOf(st).object, ctx).toBe(orbitCam)
          if (!s.viewing) {
            const t = controlsOf(st).target
            const off = orbitCam.position.clone().sub(t)
            expect(off.distanceTo(rec.offset), ctx + ' offset').toBeLessThan(1e-3)
            expect(Math.hypot(t.x - rec.target.x, t.z - rec.target.z), ctx + ' target').toBeLessThan(1e-3)
            rec = { offset: off, target: t.clone() }
          }
        } else if (s.cameraMode === 'plan') {
          expect(st.camera, ctx).toBeInstanceOf(OrthographicCamera)
          expect(controlsOf(st).object, ctx).toBe(st.camera)
        } else if (s.cameraMode === 'walk') {
          expect(st.camera, ctx).toBe(orbitCam)
          expect(orbitCam.fov, ctx).toBe(70)
        } else {
          expect(st.camera, ctx).toBeInstanceOf(OrthographicCamera)
        }
      }
    })
  }
})
