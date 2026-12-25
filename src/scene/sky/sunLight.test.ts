// The New sun's numbers and its shadow camera (SPEC v21 21c, C4, C6).
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { SKY } from '../Lights'
import { ENV_INTENSITY, FILL_DAY, FILL_DAY_ROOM, FILL_NIGHT, fillStrength, fitShadow, houseBounds, ROOM_SKY, SHADOW_MARGIN, SHADOW_MIN, skyLight, SUN_STRENGTH, sunColor, sunFade, sunIntensity } from './sunLight'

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
  it('is SUN_STRENGTH at 40 degrees up, weaker toward the horizon, gone below -4', () => {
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

  it("keeps v21's fill at night, outdoors and in, and all of it in a room by day", () => {
    expect(fillStrength(30, 0)).toBe(FILL_DAY)
    expect(fillStrength(30, 1)).toBe(FILL_DAY_ROOM)
    expect(fillStrength(30, 0.5)).toBeCloseTo((FILL_DAY + FILL_DAY_ROOM) / 2, 9)
    for (const room of [0, 1]) {
      expect(fillStrength(-30, room)).toBe(FILL_NIGHT)
      expect(fillStrength(-90, room)).toBe(FILL_NIGHT)
    }
    expect(FILL_DAY_ROOM).toBe(1.35)
    expect(FILL_NIGHT).toBeCloseTo(1.35 * 0.3, 9)
  })
})

// What the sky adds to a white wall in the shade at environment strength 1, measured on main's New look (v50 phase 1):
// the sun's height in degrees, then red, green and blue in linear light.
const SKY_ON_A_WALL: [number, number, number, number][] = [
  [8.7, 0.185, 0.228, 0.203],
  [14.4, 0.189, 0.274, 0.308],
  [23.9, 0.406, 0.511, 0.577],
  [35, 0.566, 0.724, 0.873],
  [40, 0.4, 0.642, 0.909],
  [45, 0.726, 0.94, 1.175],
  [56.5, 0.814, 1.127, 1.51],
  [78, 1.143, 1.682, 2.401],
]

describe("the sky's light (SPEC v50 rules 1 and 4)", () => {
  it('stays about the same on a shaded wall from morning to a midsummer noon, seen from outside', () => {
    const greens = SKY_ON_A_WALL.map(([elevation, , green]) => green * skyLight(elevation).g)
    expect(Math.max(...greens) / Math.min(...greens)).toBeLessThan(2)
    // Untouched it grows more than seven times.
    expect(SKY_ON_A_WALL.at(-1)![2] / SKY_ON_A_WALL[0][2]).toBeGreaterThan(7)
  })

  it('with the sun and the fill leaves a white wall in the sun far less blue than before, and no darker by much', () => {
    const fill = new Color(SKY)
    const on = (elevation: number, [r, g, b]: number[], sun: number, sky: Color, day: number) => {
      const facing = (sun * Math.cos((elevation * Math.PI) / 180)) / Math.PI
      const c = sunColor(elevation)
      return [
        c.r * facing + r * sky.r * ENV_INTENSITY + (fill.r * day) / Math.PI,
        c.g * facing + g * sky.g * ENV_INTENSITY + (fill.g * day) / Math.PI,
        c.b * facing + b * sky.b * ENV_INTENSITY + (fill.b * day) / Math.PI,
      ]
    }
    for (const [elevation, ...sky] of SKY_ON_A_WALL.filter(([height]) => height >= 40)) {
      const now = on(elevation, sky, sunIntensity(elevation), skyLight(elevation), fillStrength(elevation, 0))
      // v21's: a sun of 2.5, the whole sky and a fill of 1.35.
      const before = on(elevation, sky, (sunIntensity(elevation) * 2.5) / SUN_STRENGTH, new Color(1, 1, 1), 1.35)
      expect(now[2] / now[0]).toBeLessThan((before[2] / before[0]) * 0.69)
      // At a midsummer noon the sun only grazes a wall, and what lit it before was the blue sky.
      expect(now[0]).toBeGreaterThan(before[0] * (elevation > 60 ? 0.5 : 0.85))
    }
  })

  it('is whole and untinted at a low sun and at night, seen from outside', () => {
    for (const elevation of [18.5, 5, 0, -40]) expect(skyLight(elevation).toArray()).toEqual([1, 1, 1])
    // It changes without a jump where the share begins.
    skyLight(18.6)
      .toArray()
      .forEach((c) => expect(c).toBeCloseTo(1, 1))
  })

  it('gives a room in Walk no less light than before, and less blue', () => {
    for (const [, r, g, b] of SKY_ON_A_WALL) {
      const seen = (red: number, green: number, blue: number) => 0.2126 * red + 0.7152 * green + 0.0722 * blue
      const light = ROOM_SKY
      expect(seen(r * light.r, g * light.g, b * light.b)).toBeGreaterThan(seen(r, g, b) * 0.99)
      expect((b * light.b) / (r * light.r)).toBeLessThan((b / r) * 0.65)
    }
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
    near(houseBounds(root, (mesh) => mesh === posts).max.toArray(), [2, 3, 0.1])
  })
})
