import { describe, expect, it } from 'vitest'
import { gridLines } from './gridLines'

describe('gridLines', () => {
  it('runs edge to edge across the lot at the step', () => {
    expect(gridLines(12, 1)).toHaveLength(25)
    expect(gridLines(12, 1).slice(0, 3)).toEqual([-12, -11, -10])
    expect(gridLines(12, 0.25)).toHaveLength(97)
    expect(gridLines(12, 0.25).at(-1)).toBe(12)
  })

  it('lands a 0.1 m step on clean tenths, ending on the far edge', () => {
    const lines = gridLines(12, 0.1)
    expect(lines).toHaveLength(241)
    expect(lines.slice(0, 3)).toEqual([-12, -11.9, -11.8])
    expect(lines.at(-1)).toBe(12)
  })

  it('leaves out the lines a coarser grid already draws', () => {
    expect(gridLines(12, 0.5, 1).slice(0, 3)).toEqual([-11.5, -10.5, -9.5])
    expect(gridLines(12, 0.25, 1)).toHaveLength(96 - 24)
    // Tenths between quarter metres: 0.25 and 0.75 are not tenths, 0.5 and 1 are.
    const fine = gridLines(12, 0.1, 0.25)
    expect(fine).not.toContain(-11.5)
    expect(fine).toContain(-11.9)
    expect(fine).toHaveLength(241 - 49)
  })
})
