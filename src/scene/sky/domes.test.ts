// v51: the night sky and the clouds hung over three's sky (SPEC v51 rules 5 and 7).
import { Mesh, MeshBasicMaterial, OneFactor, Raycaster, Vector3, ZeroFactor } from 'three'
import { describe, expect, it } from 'vitest'
import { createDomes, createSunMark } from './domes'
import { TO_MOON } from './nightLight'

const parts = (domes = createDomes()) => {
  const [grey, blue, stars, moon] = domes.object.children as Mesh<never, MeshBasicMaterial>[]
  return { domes, grey, blue, stars, moon }
}
const DAY = { night: 0, overcast: false, cloudDay: 1 }

describe('the domes', () => {
  it("shows nothing by day: three's sky alone", () => {
    const { domes, grey, blue, stars, moon } = parts()
    expect(domes.set(DAY)).toBe(false)
    expect([grey, blue, stars, moon].map((mesh) => mesh.visible)).toEqual([false, false, false, false])
  })

  it('adds the blue, the stars and the moon as night comes, the stars last', () => {
    const { domes, grey, blue, stars, moon } = parts()
    expect(domes.set({ ...DAY, night: 0.5 })).toBe(false)
    expect([grey, blue, stars, moon].map((mesh) => mesh.visible)).toEqual([false, true, true, true])
    expect(stars.material.color.r).toBeLessThan(blue.material.color.r)
    for (const { material } of [blue, stars, moon]) expect([material.blendSrc, material.blendDst]).toEqual([OneFactor, OneFactor])
    domes.set({ ...DAY, night: 1 })
    expect([blue.material.color.r, stars.material.color.r]).toEqual([1, 1])
  })

  it('puts the grey sky in place of everything under cloud, night or day', () => {
    const { domes, grey, blue, stars, moon } = parts()
    for (const night of [0, 1]) {
      expect(domes.set({ night, overcast: true, cloudDay: 1 - night })).toBe(true)
      expect([grey, blue, stars, moon].map((mesh) => mesh.visible)).toEqual([true, false, false, false])
    }
  })

  it('hangs the moon where its light comes from, with no star before it', () => {
    const { stars, moon } = parts()
    expect(moon.position.clone().normalize().distanceTo(TO_MOON)).toBeLessThan(1e-6)
    const at = (stars as unknown as Mesh).geometry.getAttribute('position')
    const nearest = Math.min(...Array.from({ length: at.count }, (_, i) => new Vector3().fromBufferAttribute(at, i).angleTo(TO_MOON)))
    expect((nearest * 180) / Math.PI).toBeGreaterThan(2)
  })

  it('marks the moon to glow as it comes, and neither the blue nor the stars (SPEC v51 rule 9)', () => {
    const { domes, blue, stars, moon } = parts()
    domes.set({ ...DAY, night: 0.5 })
    expect([blue, stars, moon].map(({ material }) => material.blendSrcAlpha)).toEqual([ZeroFactor, ZeroFactor, OneFactor])
    for (const { material } of [blue, stars, moon]) expect(material.blendDstAlpha).toBe(OneFactor)
    expect(moon.material.opacity).toBe(0.5)
  })

  it("marks the sun's disc while it glows, in front of the sky and facing the camera, and draws no colour of its own", () => {
    const { mesh, set } = createSunMark()
    const toSun = new Vector3(-3, 1, 2).normalize()
    set(toSun, 0.4)
    expect(mesh.visible).toBe(true)
    expect(mesh.material).toMatchObject({ opacity: 0.4, blendSrc: ZeroFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor, depthWrite: false })
    expect(mesh.position.clone().normalize().distanceTo(toSun)).toBeLessThan(1e-6)
    expect(new Vector3(0, 0, 1).applyQuaternion(mesh.quaternion).distanceTo(toSun.clone().negate())).toBeLessThan(1e-6)
    set(toSun, 0)
    expect(mesh.visible).toBe(false)
  })

  it('is the same sky every time, and nothing in it can be picked', () => {
    const [a, b] = [parts(), parts()]
    const positions = (mesh: unknown) => Array.from((mesh as Mesh).geometry.getAttribute('position').array)
    expect(positions(a.stars)).toEqual(positions(b.stars))
    a.domes.set({ ...DAY, night: 1 })
    a.domes.object.updateMatrixWorld(true)
    expect(new Raycaster(new Vector3(), TO_MOON).intersectObject(a.domes.object, true)).toEqual([])
  })
})
