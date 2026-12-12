import { describe, expect, it } from 'vitest'
import { measureLabel, measureLength, planDistance } from './measure'

const ground = (x: number, z: number) => ({ x, y: 0, z })

describe('measureLabel', () => {
  it('shows the length alone when the ends are at one height', () => {
    expect(measureLabel(ground(0, 0), ground(3.45, 0))).toBe('3.45 m')
    expect(measureLabel(ground(0, 0), { x: 3, y: 0.004, z: 0 })).toBe('3 m')
  })

  it('shows the plan distance across and the height up when the ends differ', () => {
    const label = measureLabel(ground(0, 0), { x: 7, y: 1, z: 0 })
    expect(label).toBe('7.07 m · across 7 m · up 1 m')
  })

  it('reads the length in space, and the plan distance on its own', () => {
    expect(measureLength(ground(0, 0), { x: 3, y: 4, z: 0 })).toBeCloseTo(5, 12)
    expect(planDistance(ground(0, 0), { x: 3, y: 4, z: 4 })).toBeCloseTo(5, 12)
  })
})
