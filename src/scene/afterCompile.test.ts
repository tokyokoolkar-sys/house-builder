import { DirectionalLight, Group, RenderTarget, Scene, Texture, type EventDispatcher } from 'three'
import { expect, it } from 'vitest'
import { sweepAfter } from './afterCompile'

const counted = (thing: object) => {
  const heard = { times: 0 }
  ;(thing as EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => (heard.times += 1))
  return heard
}

it('lets go once more of the lights and the sky that left while a compile went on, and of nothing that stayed', () => {
  const scene = new Scene()
  const [kept, left, pool] = [new DirectionalLight(), new DirectionalLight(), new Group()]
  pool.add(left)
  scene.add(kept, pool)
  const sky = new RenderTarget(4, 4)
  scene.environment = sky.texture
  const [ofKept, ofLeft, ofSky] = [kept, left, sky].map(counted)

  sweepAfter(scene)()
  expect([ofKept.times, ofLeft.times, ofSky.times]).toEqual([0, 0, 0])

  const sweep = sweepAfter(scene)
  scene.remove(pool)
  scene.environment = new Texture()
  sweep()
  const goneBefore = new DirectionalLight()
  const ofGone = counted(goneBefore)
  sweepAfter(scene, [kept, goneBefore])()
  expect(ofGone.times).toBe(1)
  expect([ofKept.times, ofLeft.times, ofSky.times]).toEqual([0, 1, 1])
})
