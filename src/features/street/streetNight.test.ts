// v51: the street at night (SPEC v51 rule 7): the lamps, and their light on the ground (the windows:
// neighbours/neighbourGeometry.test.ts).
import { DataUtils } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { lotOf } from '../../core/lot'
import { streetContext } from '../site/street'
import { KERB_HEIGHT, streetSurfaces } from './streetGeometry'
import { trianglesOf } from './neighbours/testFaces'
import { lightPoles, POLE } from './poles'
import { lampAt, lampHeads, lampLight, litGround, POOL_RADIUS, poolLight } from './streetNight'

const doc = emptyDoc()
const street = streetContext(lotOf(doc), { streets: ['top', 'left'], seed: 9, wind: 270 })!

describe('the street lamps', () => {
  it('has lamps to look at', () => {
    expect(street.lights.length).toBeGreaterThan(0)
  })

  it('hang under the arms of poles that stand on the ground, each arm out towards its road (SPEC v45 C8)', () => {
    for (const facing of [0, 90, 180, 270] as const) {
      const light = { x: 5, z: -3, facing }
      const corners = trianglesOf(lightPoles([light])).flat()
      expect(Math.min(...corners.map(([, y]) => y))).toBe(0)
      expect(Math.max(...corners.map(([, y]) => y))).toBe(POLE.height)
      const [x, z] = lampAt(light)
      const out = [Math.sign(x - light.x), Math.sign(z - light.z)]
      expect(out).toEqual({ 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }[facing])
      // how far the faces go each way from the pole's middle: out to the arm's end, and no farther back than the pole
      const along = corners.map(([a, , b]) => (a - light.x) * out[0] + (b - light.z) * out[1])
      expect(Math.max(...along)).toBeCloseTo(POLE.arm)
      expect(Math.min(...along)).toBeCloseTo(-POLE.side / 2)
      // the head lies round the lamp, over it
      const head = corners.filter(([, y]) => y > POLE.height - 0.3 && y < POLE.height - 0.13)
      expect(head.length).toBeGreaterThan(0)
      for (const [a, , b] of head) expect(Math.max(Math.abs(a - x), Math.abs(b - z))).toBeLessThanOrEqual(POLE.head / 2 + 1e-9)
    }
    expect(lightPoles([]).count).toBe(0)
  })

  it('glow at the end of their arms', () => {
    const heads = lampHeads(street)!.getAttribute('position')
    for (let i = 0; i < heads.count; i += 1) {
      const near = Math.min(...street.lights.map((light) => Math.hypot(lampAt(light)[0] - heads.getX(i), lampAt(light)[1] - heads.getZ(i))))
      expect(near).toBeLessThan(POLE.head)
      expect(heads.getY(i)).toBeGreaterThan(POLE.height - 0.5)
      expect(heads.getY(i)).toBeLessThan(POLE.height)
    }
    expect(lampHeads({ ...street, lights: [] })).toBeNull()
    expect(lampLight({ ...street, lights: [] })).toBeNull()
  })

  it('light the ground by what each gives, added up where two meet, and no farther than a pool', () => {
    const light = lampLight(street)!
    const { data, width, height } = light.map.image as { data: Uint16Array; width: number; height: number }
    expect([width * 0.25, height * 0.25]).toEqual([light.w, light.d])
    let most = 0
    for (let j = 0; j < height; j += 3) {
      for (let i = 0; i < width; i += 3) {
        const [x, z] = [light.minX + (i + 0.5) * 0.25, light.minZ + (j + 0.5) * 0.25]
        const lit = street.lights.reduce((sum, lamp) => sum + poolLight(Math.min(POOL_RADIUS, Math.hypot(lampAt(lamp)[0] - x, lampAt(lamp)[1] - z))), 0)
        const at = (j * width + i) * 4
        expect(DataUtils.fromHalfFloat(data[at])).toBeCloseTo(lit, 2)
        most = Math.max(most, lit)
      }
    }
    // Two lamps at a corner: brighter between them than either gives there, and nothing like their product.
    expect(most).toBeGreaterThan(0.9)
    expect(most).toBeLessThan(2)
    // Dark all round its edge, so what lies past it stays unlit.
    for (let i = 0; i < width; i += 1) expect([data[i * 4], data[((height - 1) * width + i) * 4]].every((v) => DataUtils.fromHalfFloat(v) < 1e-3)).toBe(true)
  })

  it('light only the ground there is: its own triangles, facing up as they do, with the spot each is at', () => {
    const light = lampLight(street)!
    const surfaces = streetSurfaces(lotOf(doc), street)
    const lit = litGround([surfaces.carriage, surfaces.sidewalk, ...surfaces.grass], light)!
    const [at, uv] = [lit.getAttribute('position'), lit.getAttribute('uv')]
    const { extent } = street
    for (let i = 0; i < at.count; i += 1) {
      expect(at.getX(i)).toBeGreaterThanOrEqual(extent.minX - 1e-4)
      expect(at.getX(i)).toBeLessThanOrEqual(extent.maxX + 1e-4)
      expect(at.getZ(i)).toBeGreaterThanOrEqual(extent.minZ - 1e-4)
      expect(at.getZ(i)).toBeLessThanOrEqual(extent.maxZ + 1e-4)
      expect([0, -KERB_HEIGHT].some((y) => Math.abs(at.getY(i) - y) < 1e-6)).toBe(true)
      expect(light.minX + uv.getX(i) * light.w).toBeCloseTo(at.getX(i), 2)
      expect(light.minZ + uv.getY(i) * light.d).toBeCloseTo(at.getZ(i), 2)
    }
    for (let i = 0; i < at.count; i += 3) {
      const [ax, az, bx, bz] = [at.getX(i + 1) - at.getX(i), at.getZ(i + 1) - at.getZ(i), at.getX(i + 2) - at.getX(i), at.getZ(i + 2) - at.getZ(i)]
      expect(az * bx - ax * bz).toBeGreaterThan(0)
    }
    expect(litGround([{ minX: 500, maxX: 510, minZ: 0, maxZ: 5 }], light)).toBeNull()
  })

  it('fade evenly to nothing at the edge', () => {
    expect(poolLight(0)).toBe(1)
    expect(poolLight(POOL_RADIUS)).toBe(0)
    for (let away = 0; away < POOL_RADIUS; away += 0.25) expect(poolLight(away + 0.25)).toBeLessThan(poolLight(away))
  })
})
