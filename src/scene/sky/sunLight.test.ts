// The New sun's numbers and its shadow camera (SPEC v21 21c, C4, C6).
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { fillShare, fitShadow, houseBounds, NIGHT_FILL, SHADOW_MARGIN, SHADOW_MIN, SUN_STRENGTH, sunColor, sunFade, sunIntensity } from './sunLight'

/** A camera set as DirectionalLightShadow sets it: at the light, looking at the target, with the fitted box. */
function cameraFor(fit: ReturnType<typeof fitShadow>): OrthographicCamera {
  const camera = new OrthographicCamera(fit.left, fit.right, fit.top, fit.bottom, fit.near, fit.far)
  camera.position.copy(fit.position)
  camera.lookAt(fit.target)
  camera.updateMatrixWorld()
  return camera
}

const corners = (min: Vector3, max: Vector3) =>
  Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z))

const SUNS = [
  new Vector3(-17, 17, 11).normalize(),
  new Vector3(0.3, 0.05, -0.9).normalize(),
  new Vector3(0, 1, 0),
  new Vector3(0.001, 0.9999, 0).normalize(),
  new Vector3(1, 0.6, 1).normalize(),
]

describe('the shadow fit', () => {
  const house = { min: new Vector3(-7, -0.5, -4), max: new Vector3(5, 8.2, 6) }

  it.each(SUNS.map((sun) => [sun.toArray().map((v) => v.toFixed(2)).join(', '), sun] as const))(
    'holds every corner of the house and its margin, sun (%s)',
    (_, sun) => {
      const fit = fitShadow(house, sun)
      const camera = cameraFor(fit)
      const grown = { min: house.min.clone().subScalar(SHADOW_MARGIN), max: house.max.clone().addScalar(SHADOW_MARGIN) }
      for (const corner of corners(grown.min, grown.max)) {
        const p = corner.applyMatrix4(camera.matrixWorldInverse)
        expect(p.x).toBeGreaterThanOrEqual(fit.left - 1e-9)
        expect(p.x).toBeLessThanOrEqual(fit.right + 1e-9)
        expect(p.y).toBeGreaterThanOrEqual(fit.bottom - 1e-9)
        expect(p.y).toBeLessThanOrEqual(fit.top + 1e-9)
        expect(-p.z).toBeGreaterThanOrEqual(fit.near - 1e-9)
        expect(-p.z).toBeLessThanOrEqual(fit.far + 1e-9)
      }
      expect(fit.near).toBeGreaterThan(0)
      // The light stands along the sun from the centre.
      expect(fit.position.clone().sub(fit.target).normalize().dot(sun)).toBeCloseTo(1, 9)
    },
  )

  it('reaches as far as the ground under the house, so the cast shadow is not cut off', () => {
    const sun = new Vector3(0.6, 0.25, 0.4).normalize()
    const fit = fitShadow(house, sun)
    const camera = cameraFor(fit)
    // where a ray from the house's top corner, along the light, meets the ground
    const top = new Vector3(house.min.x - SHADOW_MARGIN, house.max.y + SHADOW_MARGIN, house.min.z - SHADOW_MARGIN)
    const ground = top.clone().addScaledVector(sun, -(top.y - house.min.y) / sun.y)
    const p = ground.applyMatrix4(camera.matrixWorldInverse)
    expect(-p.z).toBeLessThanOrEqual(fit.far + 1e-9)
  })

  it('is at least 6 m across for a tiny house or an empty lot', () => {
    for (const sun of SUNS) {
      const fit = fitShadow({ min: new Vector3(0, 0, 0), max: new Vector3(0.2, 0.2, 0.2) }, sun)
      expect(fit.right - fit.left).toBeGreaterThanOrEqual(SHADOW_MIN - 1e-9)
      expect(fit.top - fit.bottom).toBeGreaterThanOrEqual(SHADOW_MIN - 1e-9)
    }
  })
})

describe('the sun light', () => {
  it("is Classic's strength at 40 degrees up, weaker toward the horizon, gone below -4", () => {
    expect(sunIntensity(40)).toBeCloseTo(SUN_STRENGTH, 9)
    expect(sunIntensity(10)).toBeLessThan(sunIntensity(40))
    expect(sunIntensity(2)).toBeGreaterThan(0)
    expect(sunIntensity(-4)).toBe(0)
    expect(sunIntensity(-20)).toBe(0)
    expect(sunFade(2)).toBe(1)
    expect(sunFade(-4)).toBe(0)
  })

  it("is warmer low, Classic's colour at 40 degrees", () => {
    expect(sunColor(40).getHexString()).toBe('ffd4a0')
    const low = sunColor(5)
    const high = sunColor(70)
    expect(low.b / low.r).toBeLessThan(high.b / high.r)
  })

  it('dims the fill to about 30% at night, never to 0', () => {
    expect(fillShare(30)).toBe(1)
    expect(fillShare(-30)).toBeCloseTo(NIGHT_FILL, 9)
    expect(fillShare(-90)).toBeGreaterThan(0)
  })
})

describe("the house's bounds", () => {
  it('cover the meshes and instances drawn, leaving out scenery and what is hidden', () => {
    const root = new Group()
    const ground = new Group()
    ground.userData.scenery = true
    ground.add(new Mesh(new BoxGeometry(24, 1, 24)))
    const wall = new Mesh(new BoxGeometry(2, 3, 0.2))
    wall.position.set(1, 1.5, 0)
    const hidden = new Mesh(new BoxGeometry(1, 1, 1))
    hidden.position.set(40, 0, 0)
    hidden.visible = false
    const posts = new InstancedMesh(new BoxGeometry(0.2, 1, 0.2), new MeshBasicMaterial(), 2)
    posts.setMatrixAt(0, new Matrix4().makeTranslation(-3, 0.5, 0))
    posts.setMatrixAt(1, new Matrix4().makeTranslation(0, 0.5, 4))
    root.add(ground, wall, hidden, posts)
    const box = houseBounds(root)
    const near = (got: number[], want: number[]) => got.forEach((value, i) => expect(value).toBeCloseTo(want[i], 6))
    near(box.min.toArray(), [-3.1, 0, -0.1])
    near(box.max.toArray(), [2, 3, 4.1])
  })
})
