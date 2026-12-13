// The meter is on only with ?fps (SPEC v21 rule 2).
import { describe, expect, it } from 'vitest'
import { meterLines, meterRequested } from './meterStore'

describe('meterRequested', () => {
  it('is on with ?fps in the URL and off without it', () => {
    expect(meterRequested('?fps')).toBe(true)
    expect(meterRequested('?look=new&fps')).toBe(true)
    expect(meterRequested('')).toBe(false)
    expect(meterRequested('?look=new')).toBe(false)
  })
})

describe('meterLines', () => {
  it('is empty before the first frame', () => {
    expect(meterLines(null)[0]).toBe('CPU ... GPU ...')
  })

  it('shows the median and the 95th percentile, and n/a for a GPU without a timer', () => {
    const [first, second] = meterLines({
      cpu: { median: 3.1, p95: 5 },
      gpu: null,
      frames: 120,
      renderer: 'ANGLE test',
    })
    expect(first).toBe('CPU 3.1 / 5.0 ms  GPU n/a  (120)')
    expect(second).toBe('ANGLE test')
  })
})
