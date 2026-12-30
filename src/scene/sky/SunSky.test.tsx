// The New sun's shadow fit follows what is shown, not only the doc (SPEC v21 21c, C4): the bounds are taken again
// after the active level or the cutaway changes.
import { act, createRef } from 'react'
import { DirectionalLight, Group, Mesh, MeshBasicMaterial, BoxGeometry, Texture, WebGLRenderTarget, type Scene } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { useUI } from '../../core/ui'
import { mountRig, type RigRoot } from '../camera/rigHarness'
import { SUNLIT } from '../rays/sunlit'
import { SunSky } from './SunSky'
import { skyOf } from './sunLight'

// The test renderer draws nothing, so PMREM cannot run: a stand-in map, a fresh one each time or (as on WebGPU) one kept.
const maps = vi.hoisted(() => ({ keep: false, made: [] as { dispose: () => void }[] }))
vi.mock('./environment', () => ({
  createEnvironmentBuilder: () => ({
    build: () => {
      if (maps.keep && maps.made.length) return maps.made.at(-1)
      const target = new WebGLRenderTarget(1, 1)
      target.texture = new Texture()
      vi.spyOn(target, 'dispose')
      maps.made.push(target)
      return target
    },
    dispose: () => {},
  }),
}))

const BOUNDS_DELAY_MS = 250

let rig: RigRoot
let low: Mesh
let high: Mesh

beforeEach(async () => {
  vi.useFakeTimers()
  useUI.setState({ cameraMode: 'orbit', activeLevelId: GROUND_LEVEL_ID, cutaway: 'up' })
  const content = createRef<Group>()
  // a ground part, always shown; an upper part, hidden at first
  low = new Mesh(new BoxGeometry(4, 1, 4), new MeshBasicMaterial())
  low.position.set(0, 0.5, 0)
  high = new Mesh(new BoxGeometry(4, 2, 4), new MeshBasicMaterial())
  high.position.set(0, 7, 0)
  high.visible = false
  rig = await mountRig(
    <>
      <group ref={content}>
        <primitive object={low} />
        <primitive object={high} />
      </group>
      <SunSky content={content} />
    </>,
  )
  await settle()
})
afterEach(async () => {
  await rig.unmount()
  expect([SUNLIT.sun, SUNLIT.street, SUNLIT.house]).toEqual([null, null, null])
  vi.useRealTimers()
  useUI.setState({ cameraMode: 'orbit', activeLevelId: GROUND_LEVEL_ID, cutaway: 'up' })
})

const settle = () => act(async () => { vi.advanceTimersByTime(BOUNDS_DELAY_MS + 50) })

/** the height the shadow camera covers, from the sun's own fitted box */
function shadowHeight(): number {
  const { camera } = SUNLIT.sun!.shadow
  return camera.top - camera.bottom
}

describe("the street's light (SPEC v53 rule 2)", () => {
  it('stands after the sun, casts, and lights nothing', () => {
    const lights: DirectionalLight[] = []
    rig.state().scene.traverse((o) => {
      if (o instanceof DirectionalLight) lights.push(o)
    })
    expect(lights).toEqual([SUNLIT.sun, SUNLIT.street])
    expect(lights.map((light) => light.castShadow)).toEqual([true, true])
    expect(SUNLIT.street!.intensity).toBe(0)
  })
})

describe("the environment map (SPEC v50 rule 1)", () => {
  // v57: a first picture without it had every surface's shader made twice.
  it('is there before the first picture', async () => {
    const sky = await mountRig(<SunSky content={createRef<Group>()} />)
    expect(sky.state().scene.environment).not.toBeNull()
    await sky.unmount()
    await rig.unmount()
    rig = await mountRig(<SunSky content={createRef<Group>()} />)
  })

  it('says what its sky was multiplied by, for those who look at the sky through it, and what a room in Walk takes in its place', async () => {
    await settle()
    const outside = skyOf(rig.state().scene.environment)!
    expect(outside.walking).toBe(false)
    expect(outside.rooms).toBe(outside.light)
    await act(async () => useUI.setState({ cameraMode: 'walk' }))
    await settle()
    const inside = skyOf(rig.state().scene.environment)!
    expect(inside.walking).toBe(true)
    // Nobody stands anywhere yet: the outdoors' sky is Orbit's.
    expect(inside.light.toArray()).toEqual(outside.light.toArray())
    expect(inside.rooms.toArray()).not.toEqual(outside.rooms.toArray())
  })

  it('is let go of when another takes its place, and kept when it was drawn over', async () => {
    await settle()
    const walk = async (cameraMode: 'walk' | 'orbit') => {
      await act(async () => useUI.setState({ cameraMode }))
      await settle()
    }
    const first = maps.made.at(-1)!
    maps.keep = true
    await walk('walk')
    expect(first.dispose).not.toHaveBeenCalled()
    maps.keep = false
    await walk('orbit')
    expect(maps.made.at(-1)).not.toBe(first)
    expect(first.dispose).toHaveBeenCalledOnce()
  })
})

describe('what the sun rays are told (SPEC v51 rule 12)', () => {
  it('is the sun, the house and each picture in which something of the house moved, not the sun alone', () => {
    const { scene } = rig.state()
    const picture = () => {
      scene.updateMatrixWorld()
      const before = SUNLIT.changes
      ;(scene as Scene & { onBeforeRender: () => void }).onBeforeRender()
      return SUNLIT.changes - before
    }
    expect(SUNLIT.sun).toBeInstanceOf(DirectionalLight)
    expect(SUNLIT.house?.current?.children).toEqual([low, high])
    low.castShadow = true
    picture()
    expect(picture()).toBe(0)
    low.position.x += 1
    expect([picture(), picture()]).toEqual([1, 0])
    SUNLIT.sun!.position.x += 1
    expect(picture()).toBe(0)
  })
})

describe("the shadow fit follows what is shown", () => {
  it('is taken again after the active level changes, with no change to the doc', async () => {
    await settle()
    const before = shadowHeight()
    high.visible = true
    await act(async () => useUI.setState({ activeLevelId: 'upper' }))
    await settle()
    expect(shadowHeight()).toBeGreaterThan(before + 3)
  })

  it('is taken again after the cutaway changes, with no change to the doc', async () => {
    await settle()
    const before = shadowHeight()
    high.visible = true
    await act(async () => useUI.setState({ cutaway: 'cutaway' }))
    await settle()
    expect(shadowHeight()).toBeGreaterThan(before + 3)
  })

  it('is not taken again for a change nothing listens to', async () => {
    await settle()
    const before = shadowHeight()
    high.visible = true
    await settle()
    expect(shadowHeight()).toBe(before)
  })
})
