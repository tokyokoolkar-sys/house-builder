// v51: the light over a day and a night, under a clear sky and a grey one (SPEC v51 rules 5 and 7).
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { cloudDay, fillLight, lampShare, mainLight, moonShare, nightShare, TO_MOON } from './nightLight'
import { fillStrength, sunColor, sunIntensity } from './sunLight'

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
      expect(fillLight(elevation, false, false).intensity).toBe(fillStrength(elevation, false))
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
    expect(fillLight(50, false, true).intensity).toBeGreaterThan(fillLight(50, false, false).intensity)
  })

  it('has a grey light by day: no channel far from the others', () => {
    const { r, g, b } = fillLight(50, false, true).sky
    expect(Math.max(r, g, b) / Math.min(r, g, b)).toBeLessThan(1.2)
  })

  it('goes dark with the day', () => {
    expect(cloudDay(40)).toBe(1)
    expect(cloudDay(-12)).toBe(0)
    expect(fillLight(-20, false, true).intensity).toBeLessThan(fillLight(50, false, true).intensity / 2)
  })
})
