// v51: the street at night (SPEC v51 rule 7): most windows lit, the lamps, and the flat pools of light under them.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { lotOf } from '../../core/lot'
import { streetContext } from '../site/street'
import { SHADOW_LIFT } from './groundShadows'
import type { PlacedHouse } from './houses/houseGeometry'
import { KERB_HEIGHT } from './streetGeometry'
import { lampAt, lampHeads, lampPools, litPanes, litWindows, POOL_RADIUS, poolLight } from './streetNight'
import { POLE } from './streetParts'

const doc = emptyDoc()
const street = streetContext(lotOf(doc), { streets: ['top', 'left'], seed: 9, wind: 270 })!
const houses: PlacedHouse[] = street.lots.flatMap((lot) => (lot.house ? [{ parts: lot.house.parts, x: lot.roomX, z: lot.roomZ, facing: lot.facing }] : []))
const panes = (house: PlacedHouse) => house.parts.filter((part) => part.kind === 'glass' && !part.open)

describe("the neighbours' windows at night", () => {
  it('has houses to look at, with glass that is no window among them', () => {
    expect(houses.length).toBeGreaterThan(5)
  })

  it('lights at least half of every house and not every pane of the street, the same ones each time', () => {
    houses.forEach((house, i) => expect(litPanes(house, i).length * 2, `house ${i}`).toBeGreaterThanOrEqual(panes(house).length))
    const lit = houses.reduce((sum, house, i) => sum + litPanes(house, i).length, 0)
    const all = houses.reduce((sum, house) => sum + panes(house).length, 0)
    expect(lit / all).toBeGreaterThan(0.55)
    expect(lit).toBeLessThan(all)
    houses.forEach((house, i) => expect(litPanes(house, i)).toEqual(litPanes(house, i)))
  })

  it('never lights a glass railing', () => {
    const railing = { type: 'box', min: [0, 3, 0], max: [4, 4, 0.05], paint: 'glass', kind: 'glass', open: true } as const
    expect(litPanes({ parts: [railing], x: 0, z: 0, facing: 0 }, 0)).toEqual([])
  })

  it('is a warm mesh, or none with no house', () => {
    const geometry = litWindows(houses)!
    const color = geometry.getAttribute('color')
    expect(color.count).toBe(geometry.getAttribute('position').count)
    for (let i = 0; i < color.count; i += 1) expect(color.getX(i)).toBeGreaterThan(color.getZ(i))
    expect(litWindows([])).toBeNull()
  })
})

describe('the street lamps', () => {
  it('has lamps to look at', () => {
    expect(street.lights.length).toBeGreaterThan(0)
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
    expect(lampPools({ ...street, lights: [] })).toBeNull()
  })

  it('light the ground flat, a centimetre over the lot or the road, no farther than a pool', () => {
    const pools = lampPools(street)!
    const [at, color] = [pools.getAttribute('position'), pools.getAttribute('color')]
    const levels = new Set<number>()
    let brightest = 0
    for (let i = 0; i < at.count; i += 1) {
      levels.add(Math.round(at.getY(i) * 1e4) / 1e4)
      const away = Math.min(...street.lights.map((light) => Math.hypot(lampAt(light)[0] - at.getX(i), lampAt(light)[1] - at.getZ(i))))
      expect(away).toBeLessThanOrEqual(POOL_RADIUS + 1e-3)
      brightest = Math.max(brightest, color.getX(i))
    }
    expect([...levels].sort()).toEqual([Math.round((SHADOW_LIFT - KERB_HEIGHT) * 1e4) / 1e4, SHADOW_LIFT].sort())
    expect(brightest).toBeGreaterThan(0.9)
  })

  it('face up, every one of their triangles', () => {
    const at = lampPools(street)!.getAttribute('position')
    for (let i = 0; i < at.count; i += 3) {
      const [ax, az, bx, bz] = [at.getX(i + 1) - at.getX(i), at.getZ(i + 1) - at.getZ(i), at.getX(i + 2) - at.getX(i), at.getZ(i + 2) - at.getZ(i)]
      expect(az * bx - ax * bz).toBeGreaterThan(0)
    }
  })

  it('fade evenly to nothing at the edge', () => {
    expect(poolLight(0)).toBe(1)
    expect(poolLight(POOL_RADIUS)).toBe(0)
    for (let away = 0; away < POOL_RADIUS; away += 0.25) expect(poolLight(away + 0.25)).toBeLessThan(poolLight(away))
  })
})
