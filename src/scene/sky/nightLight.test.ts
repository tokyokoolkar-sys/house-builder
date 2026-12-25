// v51: the light over a day and a night, under a clear sky and a grey one (SPEC v51 rules 5 and 7).
import { Color, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { GRASS, INDOOR_GROUND } from '../Lights'
import { cloudDay, fillLight, lampShare, mainLight, mapSky, moonShare, nightShare, roomShare, TO_MOON } from './nightLight'
import { fillStrength, ROOM_SKY, skyLight, sunColor, sunIntensity } from './sunLight'

const SUN = new Vector3(0.6, 0.5, -0.4).normalize()
const heights = Array.from({ length: 361 }, (_, i) => 90 - i / 2)

describe('the night', () => {
  it('changes nothing while the sun is up', () => {
    for (const elevation of [0, 2, 10, 45, 80]) {
      expect(nightShare(elevation)).toBe(0)
      expect(lampShare(elevation)).toBe(0)
      expect(moonShare(elevation)).toBe(0)
      const sun = mainLight(elevation, SUN, false)
      expect(sun.toward).toBe(SUN)
      expect(sun.intensity).toBe(sunIntensity(elevation))
      expect(sun.color.toArray()).toEqual(sunColor(elevation).toArray())
      expect(fillLight(elevation, 0, false).intensity).toBe(fillStrength(elevation, 0))
    }
  })

  it('is whole from 12 degrees under the horizon, where the Night button takes it', () => {
    for (const elevation of [-12, -40]) {
      expect([nightShare(elevation), lampShare(elevation), moonShare(elevation)]).toEqual([1, 1, 1])
      expect(mainLight(elevation, SUN, false).toward).toBe(TO_MOON)
      expect(mainLight(elevation, SUN, false).intensity).toBeGreaterThan(0)
    }
  })

  it.each([false, true])('turns the one light from the sun to the moon only while it gives none (overcast: %s)', (overcast) => {
    let turned = 0
    for (let i = 1; i < heights.length; i += 1) {
      const [before, now] = [mainLight(heights[i - 1], SUN, overcast), mainLight(heights[i], SUN, overcast)]
      if (before.toward !== now.toward) {
        turned += 1
        expect(before.intensity).toBeLessThan(0.02)
        expect(now.intensity).toBe(0)
      }
      // and never jumps in strength
      expect(Math.abs(now.intensity - before.intensity)).toBeLessThan(0.6)
    }
    expect(turned).toBe(1)
  })
})

describe('an overcast sky', () => {
  it('leaves almost none of the sun by day and no moon at night, under a flat, stronger fill', () => {
    expect(mainLight(50, SUN, true).intensity).toBeLessThan(sunIntensity(50) * 0.15)
    expect(mainLight(-20, SUN, true).intensity).toBe(0)
    expect(fillLight(50, 0, true).intensity).toBeGreaterThan(fillLight(50, 0, false).intensity)
  })

  it('has a grey light by day: no channel far from the others', () => {
    const { r, g, b } = fillLight(50, 0, true).sky
    expect(Math.max(r, g, b) / Math.min(r, g, b)).toBeLessThan(1.2)
  })

  it('goes dark with the day', () => {
    expect(cloudDay(40)).toBe(1)
    expect(cloudDay(-12)).toBe(0)
    expect(fillLight(-20, 0, true).intensity).toBeLessThan(fillLight(50, 0, true).intensity / 2)
  })
})

describe("a room's light and the outdoors' (v54)", () => {
  it('is a room\'s in one, in Walk alone, and everywhere in Walk at night', () => {
    expect([roomShare(40, true, 1), roomShare(40, true, 0.5), roomShare(40, true, 0)]).toEqual([1, 0.5, 0])
    expect([roomShare(40, false, 1), roomShare(-40, false, 1)]).toEqual([0, 0])
    expect([roomShare(-40, true, 0), roomShare(-40, true, 1)]).toEqual([1, 1])
    // no jump at dusk
    for (let elevation = 2; elevation > -12; elevation -= 0.25) expect(Math.abs(roomShare(elevation, true, 0) - roomShare(elevation - 0.25, true, 0))).toBeLessThan(0.06)
  })

  it.each([
    ['clear', false, 40],
    ['overcast', true, 40],
  ])('outdoors in Walk is Orbit\'s, while a room keeps a stronger sky (%s)', (_, overcast, elevation) => {
    const orbit = mapSky(elevation, overcast, false, 0)
    const walk = mapSky(elevation, overcast, true, 0)
    expect(walk.light.toArray()).toEqual(orbit.light.toArray())
    expect(orbit.rooms).toBe(orbit.light)
    expect(walk.rooms.g).toBeGreaterThan(walk.light.g * 1.5)
    // where the light goes with the walker, a room has all of it
    mapSky(elevation, overcast, true, 1).light.toArray().forEach((c, i) => expect(c).toBeCloseTo(walk.rooms.toArray()[i], 9))
    expect(fillLight(elevation, 0, overcast).ground.toArray()).not.toEqual(fillLight(elevation, 1, overcast).ground.toArray())
  })

  it('leaves the colours it mixes as they were', () => {
    const [sky, room] = [skyLight(40).toArray(), ROOM_SKY.toArray()]
    mapSky(40, false, true, 0.5)
    mapSky(40, true, true, 0.5)
    expect(ROOM_SKY.toArray()).toEqual(room)
    expect(mapSky(40, false, false, 0).light.toArray()).toEqual(sky)
    expect(mapSky(40, true, false, 0).light.toArray()).toEqual([1, 1, 1])
  })

  it('the fill\'s ground is the grass outdoors and a floor in a room', () => {
    expect(fillLight(40, 0, false).ground.toArray()).toEqual(new Color(GRASS).toArray())
    fillLight(40, 1, false).ground.toArray().forEach((c, i) => expect(c).toBeCloseTo(new Color(INDOOR_GROUND).toArray()[i], 9))
  })
})
