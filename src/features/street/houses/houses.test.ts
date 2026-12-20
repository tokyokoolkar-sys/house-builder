// v45 (SPEC v45 P1): the house module over every style, variant and roof, on rooms from today's placeHouse and the floor.
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import { COMPACT_MAX, generateHouse, partPoints, ROOM_LEAST, type HouseSpec, type Room } from './house'
import { houseGeometry, triangles } from './houseGeometry'
import { Parts, volume } from './parts'
import { roofShed } from './roofs'
import { HOUSE_STYLES, type HouseStyle } from './styles'

const STYLES = Object.keys(HOUSE_STYLES) as HouseStyle[]

/** every spec the module can be asked for */
const specs = (seed: number): HouseSpec[] =>
  STYLES.flatMap((style) => HOUSE_STYLES[style].roofs.flatMap((roof) => HOUSE_STYLES[style].variants.map((variant) => ({ style, roof, variant, seed }))))

/** rooms as the street makes them (lots 10-18 m wide, 8-30 m deep, less the setback and margins), plus the floor, the styles' least sizes and the largest */
function rooms(): Room[] {
  const random = seededRandom(7)
  const out: Room[] = [
    { w: 5, d: 5 },
    { w: 5, d: 26 },
    { w: 17, d: 5 },
    { w: 17, d: 26 },
    ...STYLES.map((s) => HOUSE_STYLES[s].least),
    ...STYLES.map((s) => ({ w: HOUSE_STYLES[s].least.w - 0.01, d: HOUSE_STYLES[s].least.d })),
  ]
  while (out.length < 60) out.push({ w: 8 + random() * 8, d: 5 + random() * 21.5 })
  return out
}

const ROOMS = rooms()

describe('generateHouse', () => {
  it('holds a compact house to 10 x 10 m however long its room (H4)', () => {
    for (const room of [{ w: 6.5, d: 25 }, { w: 7.9, d: 26 }, { w: 5, d: 24 }]) {
      for (const spec of specs(5)) {
        const house = generateHouse(spec, room)!
        if (!house.compact) continue
        expect(house.bounds.maxX - house.bounds.minX).toBeLessThanOrEqual(COMPACT_MAX + 1e-9)
        expect(house.bounds.maxZ - house.bounds.minZ).toBeLessThanOrEqual(COMPACT_MAX + 1e-9)
      }
    }
  })

  it('keeps every part of every house inside its room and on or over the ground', () => {
    for (const room of ROOMS) {
      for (const spec of specs(3)) {
        const house = generateHouse(spec, room)!
        expect(house, `${spec.style} ${spec.variant} ${room.w}x${room.d}`).not.toBeNull()
        for (const part of house.parts) {
          for (const [x, y, z] of partPoints(part)) {
            const where = `${spec.style}/${spec.roof}/${spec.variant} in ${room.w.toFixed(2)}x${room.d.toFixed(2)}: ${part.type} ${part.paint} at ${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
            expect(Math.abs(x), where).toBeLessThanOrEqual(room.w / 2 + 1e-6)
            expect(Math.abs(z), where).toBeLessThanOrEqual(room.d / 2 + 1e-6)
            expect(y, where).toBeGreaterThanOrEqual(-1e-9)
          }
        }
      }
    }
  })

  it('reports as its bounds the extent of what it drew', () => {
    for (const spec of specs(11)) {
      const house = generateHouse(spec, { w: 14, d: 18 })!
      const xs = house.parts.flatMap((p) => partPoints(p).map((q) => q[0]))
      const zs = house.parts.flatMap((p) => partPoints(p).map((q) => q[2]))
      expect(house.bounds.minX).toBe(Math.min(...xs))
      expect(house.bounds.maxX).toBe(Math.max(...xs))
      expect(house.bounds.minZ).toBe(Math.min(...zs))
      expect(house.bounds.maxZ).toBe(Math.max(...zs))
      // it stands at the room's front
      expect(house.bounds.maxZ).toBeGreaterThan(18 / 2 - 1.8)
    }
  })

  it('builds no house in a room under 5 m either way', () => {
    expect(generateHouse(specs(1)[0], { w: ROOM_LEAST - 0.01, d: 20 })).toBeNull()
    expect(generateHouse(specs(1)[0], { w: 20, d: ROOM_LEAST - 0.01 })).toBeNull()
  })

  it('builds the compact house in a room under the style least size, and the full one at it', () => {
    for (const style of STYLES) {
      const { least, roofs, variants } = HOUSE_STYLES[style]
      const spec = { style, roof: roofs[0], variant: variants[0], seed: 5 }
      expect(generateHouse(spec, { w: least.w - 0.01, d: least.d })!.compact).toBe(true)
      expect(generateHouse(spec, { w: least.w, d: least.d - 0.01 })!.compact).toBe(true)
      expect(generateHouse(spec, least)!.compact).toBe(false)
    }
  })

  it('gives the same house, part for part, for the same spec and room', () => {
    for (const spec of specs(42)) expect(generateHouse(spec, { w: 13, d: 15 })).toEqual(generateHouse(spec, { w: 13, d: 15 }))
  })

  it('varies with the seed', () => {
    const a = generateHouse({ style: 'modern', roof: 'flat', variant: 'stack', seed: 1 }, { w: 14, d: 14 })
    const b = generateHouse({ style: 'modern', roof: 'flat', variant: 'stack', seed: 2 }, { w: 14, d: 14 })
    expect(a).not.toEqual(b)
  })

  it('throws on a roof or a variant the style does not have', () => {
    expect(() => generateHouse({ style: 'modern', roof: 'gable', variant: 'stack', seed: 1 }, { w: 12, d: 12 })).toThrow(/no gable roof/)
    expect(() => generateHouse({ style: 'nordic', roof: 'gable', variant: 'loggia', seed: 1 }, { w: 12, d: 12 })).toThrow(/no loggia variant/)
  })

  it('throws on a box or a volume given inside out', () => {
    expect(() => new Parts().box(1, 0, 0, 0, 1, 1, 'white', 'massing')).toThrow(/inverted box/)
    expect(() => volume(0, 2, 1, 1, 0, 3)).toThrow(/inverted volume/)
  })

  it('stays within budget: 4000 triangles a house, 400 of them massing', () => {
    const most: Record<string, { all: number; massing: number }> = {}
    for (const room of ROOMS) {
      for (const spec of specs(9)) {
        const house = generateHouse(spec, room)!
        const g = houseGeometry([{ parts: house.parts, x: 0, z: 0, facing: 0 }])
        const all = triangles(g.massing) + triangles(g.detail) + triangles(g.glass)
        const key = spec.style
        most[key] = { all: Math.max(most[key]?.all ?? 0, all), massing: Math.max(most[key]?.massing ?? 0, triangles(g.massing)) }
        expect(all, `${spec.style}/${spec.roof}/${spec.variant}`).toBeLessThanOrEqual(4000)
        expect(triangles(g.massing), `${spec.style}/${spec.roof}/${spec.variant}`).toBeLessThanOrEqual(400)
      }
    }
    console.info('largest house per style (triangles):', JSON.stringify(most))
  })

  it('puts glass only in the glass kind and walls and roofs only in massing', () => {
    for (const spec of specs(4)) {
      const house = generateHouse(spec, { w: 14, d: 16 })!
      for (const part of house.parts) expect(part.kind === 'glass', `${spec.style} ${part.paint}`).toBe(part.paint === 'glass')
      expect(house.parts.some((p) => p.kind === 'massing')).toBe(true)
    }
  })
})

describe('houseGeometry', () => {
  const house = generateHouse({ style: 'midCentury', roof: 'gable', variant: 'carport', seed: 8 }, { w: 16, d: 14 })!

  it('turns each facing by a quarter turn about the room centre, keeping the house inside the turned room', () => {
    const room = { w: 16, d: 14 }
    const at = { x: 30, z: -20 }
    for (const facing of [0, 90, 180, 270] as const) {
      const g = houseGeometry([{ parts: house.parts, ...at, facing }])
      const box = g.massing.boundingBox!.clone().union(g.detail.boundingBox!).union(g.glass.boundingBox!)
      const [hx, hz] = facing % 180 === 0 ? [room.w / 2, room.d / 2] : [room.d / 2, room.w / 2]
      expect(box.min.x).toBeGreaterThanOrEqual(at.x - hx - 1e-5)
      expect(box.max.x).toBeLessThanOrEqual(at.x + hx + 1e-5)
      expect(box.min.z).toBeGreaterThanOrEqual(at.z - hz - 1e-5)
      expect(box.max.z).toBeLessThanOrEqual(at.z + hz + 1e-5)
    }
  })

  it('points the front where the facing says: 0 to +z, 90 to +x, 180 to -z, 270 to -x', () => {
    // the house stands at its room's front, so its middle lies on the front's side of the room centre
    const middle = (facing: 0 | 90 | 180 | 270) => {
      const box = houseGeometry([{ parts: house.parts, x: 0, z: 0, facing }]).massing.boundingBox!
      return { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2 }
    }
    expect(middle(0).z).toBeGreaterThan(0)
    expect(middle(90).x).toBeGreaterThan(0)
    expect(middle(180).z).toBeLessThan(0)
    expect(middle(270).x).toBeLessThan(0)
  })

  it('gives every vertex a unit normal and a palette colour, and draws each kind once', () => {
    const g = houseGeometry([
      { parts: house.parts, x: 0, z: 0, facing: 0 },
      { parts: house.parts, x: 40, z: 0, facing: 90 },
    ])
    for (const geometry of [g.massing, g.detail, g.glass]) {
      const normals = geometry.getAttribute('normal')
      for (let i = 0; i < normals.count; i++) expect(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i))).toBeCloseTo(1, 5)
      expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count)
    }
    const one = houseGeometry([{ parts: house.parts, x: 0, z: 0, facing: 0 }])
    expect(triangles(g.massing)).toBe(2 * triangles(one.massing))
  })

  it('winds every face of a box outward', () => {
    const parts = new Parts()
    parts.box(-1, 0, -2, 1, 3, 2, 'white', 'massing')
    const g = houseGeometry([{ parts: parts.list, x: 0, z: 0, facing: 90 }]).massing
    const pos = g.getAttribute('position')
    const nor = g.getAttribute('normal')
    for (let i = 0; i < pos.count; i += 3) {
      const c = [0, 1, 2].map((k) => [pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)])
      const mid = [0, 1, 2].map((a) => (c[0][a] + c[1][a] + c[2][a]) / 3)
      // the box's centre is (0, 1.5, 0) after the turn too
      expect((mid[0] - 0) * nor.getX(i) + (mid[1] - 1.5) * nor.getY(i) + (mid[2] - 0) * nor.getZ(i)).toBeGreaterThan(0)
    }
  })
})

describe('roofShed', () => {
  // the reviewer's case: the slab fell short of both walls and cut into the volume
  it.each([true, false])('reaches past both walls, high over the high wall and under the low one (highBack %s)', (highBack) => {
    const v = volume(-3, -2, 3, 4, 0, 2.9)
    const parts = new Parts()
    const pitch = 12
    const top = roofShed(parts, v, highBack, pitch, 0.35, 0.12, 'charcoal', 'white')
    const slab = parts.list.find((p) => p.type === 'slab')!
    if (slab.type !== 'slab') throw new Error('no slab')
    const zs = slab.points.map((p) => p[2])
    // the low edge 0.35 m past the low wall, the high edge 0.3 m past the high wall
    expect(Math.min(...zs)).toBeCloseTo(v.z0 - (highBack ? 0.3 : 0.35), 9)
    expect(Math.max(...zs)).toBeCloseTo(v.z1 + (highBack ? 0.35 : 0.3), 9)
    // the slab's underside lies on the side walls' slope: wall height at the low wall, wall height plus rise at the high one
    const t = Math.tan((pitch * Math.PI) / 180)
    const rise = (v.z1 - v.z0) * t
    const zh = highBack ? v.z0 : v.z1
    const underside = (z: number) => {
      const [a, b] = [slab.points[0], slab.points[2]]
      return a[1] + ((z - a[2]) / (b[2] - a[2])) * (b[1] - a[1])
    }
    expect(underside(zh)).toBeCloseTo(v.y1 + rise, 9)
    expect(underside(highBack ? v.z1 : v.z0)).toBeCloseTo(v.y1, 9)
    expect(top).toBeCloseTo(v.y1 + rise + 0.3 * t + 0.12, 9)
  })
})
