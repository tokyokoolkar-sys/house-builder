// The haze beyond the lot (SPEC v51 rule 10): its colour and thickness by the sun and the weather, and where it is.
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { lotHalf } from '../../core/lot'
import { useHouse } from '../../core/store'
import { useSunSettings } from '../../core/sunSettings'
import { mountRig } from '../camera/rigHarness'
import { goldenShare, hazeAt, useHaze } from './haze'

const NOON = 60
const GOLDEN = 8
const NIGHT = -12

describe('the haze by the sun', () => {
  it('is faint at noon, and thickest when the sun is low', () => {
    expect(hazeAt(NOON, false).density).toBeLessThan(hazeAt(GOLDEN, false).density / 2)
    expect(hazeAt(NIGHT, false).density).toBeGreaterThan(hazeAt(NOON, false).density)
  })

  it('is warm under a low sun, blue at night and grey under cloud', () => {
    const warm = hazeAt(GOLDEN, false).color
    const night = hazeAt(NIGHT, false).color
    const grey = hazeAt(NOON, true).color
    expect(warm.r).toBeGreaterThan(warm.b * 1.5)
    expect(night.b).toBeGreaterThan(night.r * 2)
    expect(night.b).toBeLessThan(warm.b)
    expect(Math.max(grey.r, grey.g, grey.b) / Math.min(grey.r, grey.g, grey.b)).toBeLessThan(1.1)
    expect(hazeAt(NIGHT, true).color.r).toBeLessThan(grey.r / 4)
  })

  it('changes smoothly as the sun moves: no step anywhere', () => {
    for (const overcast of [false, true]) {
      for (let elevation = -20; elevation < 70; elevation += 0.25) {
        const [a, b] = [hazeAt(elevation, overcast), hazeAt(elevation + 0.25, overcast)]
        expect(Math.abs(a.density - b.density)).toBeLessThan(0.0005)
        for (const part of ['r', 'g', 'b'] as const) expect(Math.abs(a.color[part] - b.color[part])).toBeLessThan(0.08)
      }
    }
  })

  it('counts the low sun whole at the golden hour, and not at all at noon or after dark', () => {
    expect([goldenShare(GOLDEN), goldenShare(NOON), goldenShare(NIGHT)]).toEqual([1, 0, 0])
  })
})

describe('the haze round a house', () => {
  afterEach(() => useHouse.setState({ doc: emptyDoc() }))

  it('begins at the edge of the lot, and there is none without a street', async () => {
    let haze!: ReturnType<typeof useHaze>
    function Probe() {
      haze = useHaze()
      return null
    }
    const doc = emptyDoc()
    useHouse.setState({ doc })
    useSunSettings.setState({ hour: 12 })
    const rig = await mountRig(<Probe />)
    expect(haze.density).toBe(0)
    const street = { ...doc, site: { ...doc.site, context: { streets: ['top'], seed: 1, wind: 0 } } }
    await act(async () => useHouse.setState({ doc: street as never }))
    expect(haze.density).toBeGreaterThan(0)
    const half = lotHalf(useHouse.getState().doc)
    expect(haze.half.toArray()).toEqual([half.x, half.z])
    await rig.unmount()
  })
})
