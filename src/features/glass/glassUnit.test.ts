// v34 (SPEC v34 rules 3, 4, 7, 8): a glass unit's layers, its fit in the frame, and the card's lines.
import { describe, expect, it } from 'vitest'
import type { GlassUnit } from '../../core/types'
import { drawnUnit, fitText, layersText, paneCount, paneOpacity, sameUnit, thickestPane, unitLayers, unitMillimetres } from './glassUnit'

const RECESSED = 0.08
const MIDDLE = 0.19

describe('a glass unit as layers (SPEC v34 rule 3)', () => {
  it.each<[GlassUnit | undefined, number[]]>([
    [undefined, [10]],
    [{ kind: 'thin' }, [10]],
    [{ kind: 'single' }, [6]],
    [{ kind: 'laminated' }, [10]],
    [{ kind: 'double' }, [4, 16, 4]],
    [{ kind: 'triple' }, [4, 16, 4, 16, 4]],
    [{ kind: 'block' }, [80]],
    [{ kind: 'custom', mm: 37 }, [37]],
  ])('%o is %o millimetres', (unit, layers) => {
    expect(unitLayers(unit)).toEqual(layers)
    expect(unitMillimetres(unit)).toBe(layers.reduce((a, b) => a + b, 0))
    expect(paneCount(unit)).toBe((layers.length + 1) / 2)
  })

  it('takes the thickest single pane: 4 for Double and Triple, the slab for the rest', () => {
    expect(thickestPane({ kind: 'double' })).toBe(4)
    expect(thickestPane({ kind: 'triple' })).toBe(4)
    expect(thickestPane({ kind: 'block' })).toBe(80)
    expect(thickestPane({ kind: 'custom', mm: 12 })).toBe(12)
    expect(thickestPane(undefined)).toBe(10)
  })

  it('treats absent and Thin as the same unit, and a custom one by its millimetres', () => {
    expect(sameUnit(undefined, { kind: 'thin' })).toBe(true)
    expect(sameUnit({ kind: 'double' }, { kind: 'double' })).toBe(true)
    expect(sameUnit({ kind: 'double' }, { kind: 'triple' })).toBe(false)
    expect(sameUnit({ kind: 'custom', mm: 24 }, { kind: 'custom', mm: 24 })).toBe(true)
    expect(sameUnit({ kind: 'custom', mm: 24 }, { kind: 'double' })).toBe(false)
    expect(sameUnit({ kind: 'custom', mm: 24 }, { kind: 'custom', mm: 25 })).toBe(false)
  })
})

describe('the drawn unit in its frame (SPEC v34 rules 3, 4)', () => {
  it('draws Thin as one 1 cm pane on the frame centre, exactly', () => {
    expect(drawnUnit(undefined, MIDDLE)).toEqual({ panes: [{ z: 0, depth: 0.01 }], gaps: [], depth: 0.01, shrunk: false })
    expect(drawnUnit({ kind: 'thin' }, RECESSED)).toEqual(drawnUnit(undefined, MIDDLE))
  })

  it('draws Double as two 4 mm panes 16 mm apart, centred, with one gap between them', () => {
    const { panes, gaps, depth, shrunk } = drawnUnit({ kind: 'double' }, MIDDLE)
    expect(shrunk).toBe(false)
    expect(depth).toBeCloseTo(0.024, 12)
    expect(panes.map((p) => p.depth)).toEqual([0.004, 0.004])
    expect(panes[0].z).toBeCloseTo(-0.01, 12)
    expect(panes[1].z).toBeCloseTo(0.01, 12)
    // 16 mm of air between the panes' inner faces.
    expect(panes[1].z - panes[1].depth / 2 - (panes[0].z + panes[0].depth / 2)).toBeCloseTo(0.016, 12)
    expect(gaps).toHaveLength(1)
    expect(gaps[0].z).toBeCloseTo(0, 12)
    expect(gaps[0].depth).toBeCloseTo(0.016, 12)
  })

  it('draws Triple as three panes and two gaps, 44 mm, which fits a recessed 80 mm frame', () => {
    const { panes, gaps, depth, shrunk } = drawnUnit({ kind: 'triple' }, RECESSED)
    expect(shrunk).toBe(false)
    expect(depth).toBeCloseTo(0.044, 12)
    expect(panes.map((p) => p.z)).toEqual([expect.closeTo(-0.02, 12), expect.closeTo(0, 12), expect.closeTo(0.02, 12)])
    expect(gaps.map((g) => g.depth)).toEqual([expect.closeTo(0.016, 12), expect.closeTo(0.016, 12)])
  })

  it('shrinks a one-slab unit to the frame less 1 cm: Block draws 70 mm in a recessed frame', () => {
    const drawn = drawnUnit({ kind: 'block' }, RECESSED)
    expect(drawn.shrunk).toBe(true)
    expect(drawn.depth).toBeCloseTo(0.07, 12)
    expect(drawn.panes).toEqual([{ z: 0, depth: expect.closeTo(0.07, 12) }])
    expect(drawnUnit({ kind: 'block' }, MIDDLE)).toMatchObject({ depth: 0.08, shrunk: false })
  })

  it('shrinks the air gaps first, equally, and keeps the panes', () => {
    // A 40 mm frame leaves 30 mm: three 4 mm panes and two 9 mm gaps.
    const drawn = drawnUnit({ kind: 'triple' }, 0.04)
    expect(drawn.shrunk).toBe(true)
    expect(drawn.depth).toBeCloseTo(0.03, 12)
    expect(drawn.panes.map((p) => p.depth)).toEqual([0.004, 0.004, 0.004])
    expect(drawn.gaps.map((g) => g.depth)).toEqual([expect.closeTo(0.009, 12), expect.closeTo(0.009, 12)])
  })
})

describe("the card's lines (SPEC v34 rules 4, 8)", () => {
  it('gives the layers', () => {
    expect(layersText({ kind: 'double' })).toBe('24 mm: 4 glass, 16 air, 4 glass')
    expect(layersText({ kind: 'triple' })).toBe('44 mm: 4 glass, 16 air, 4 glass, 16 air, 4 glass')
    expect(layersText(undefined)).toBe('10 mm: 10 glass')
    expect(layersText({ kind: 'custom', mm: 57 })).toBe('57 mm: 57 glass')
  })

  it('says when the unit is drawn thinner to fit, and only then', () => {
    expect(fitText({ kind: 'block' }, RECESSED)).toBe('Drawn 70 mm to fit the frame')
    expect(fitText({ kind: 'triple' }, RECESSED)).toBeNull()
    expect(fitText({ kind: 'custom', mm: 100 }, MIDDLE)).toBeNull()
    expect(fitText({ kind: 'custom', mm: 100 }, RECESSED)).toBe('Drawn 70 mm to fit the frame')
  })
})

describe('stacked panes blend to one pane (SPEC v34 rule 7)', () => {
  it.each([1, 2, 3])('%i panes at paneOpacity cover what is behind as one pane does', (n) => {
    for (const opacity of [0.18, 0.35, 0.5]) {
      const each = paneOpacity(opacity, n)
      // What shows through n blended panes is (1 - each)^n of what is behind; the rest is the glass's colour.
      expect(1 - (1 - each) ** n).toBeCloseTo(opacity, 12)
    }
    expect(paneOpacity(0.35, 1)).toBe(0.35)
  })
})
