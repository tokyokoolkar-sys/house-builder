// v35 traced glass: the pane maths against hand numbers (design E, B).
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { coneSpread, EDGE_COS, glassExit, glassStart, GLASS_F0, GLASS_IOR, isOuterPane, rayConeLod, schlick } from './glassMath'

const PANE = 0.004

describe('glassExit', () => {
  it('head on, the ray leaves at p + n x depth (n along the ray), whichever way n is given', () => {
    const p = new Vector3(1, 2, 3)
    const d = new Vector3(0, 0, -1)
    const n = new Vector3(0, 0, -1)
    const exit = glassExit(p, d, n, 2 * PANE, 0.024)
    expect(exit.x).toBeCloseTo(1, 12)
    expect(exit.y).toBeCloseTo(2, 12)
    expect(exit.z).toBeCloseTo(3 - 0.024, 12)
    expect(glassExit(p, d, n.clone().negate(), 2 * PANE, 0.024).distanceTo(exit)).toBeLessThan(1e-12)
  })

  it("at 45 degrees a Double's ray is shifted sideways by the slab formula for each 4 mm sheet, the air unbent", () => {
    const theta = Math.PI / 4
    const thetaR = Math.asin(Math.sin(theta) / GLASS_IOR)
    const slab = (PANE * Math.sin(theta - thetaR)) / Math.cos(thetaR)
    const p = new Vector3(0, 0, 0)
    const d = new Vector3(Math.sin(theta), 0, -Math.cos(theta))
    const n = new Vector3(0, 0, -1)
    const depth = 0.024
    const exit = glassExit(p, d, n, 2 * PANE, depth)
    // on the unit's far face
    expect(exit.z).toBeCloseTo(-depth, 12)
    // its distance from the straight line p + s d: two sheets' shift; the 16 mm of air adds none
    const along = exit.dot(d)
    const lateral = exit.clone().addScaledVector(d, -along).length()
    expect(lateral).toBeCloseTo(2 * slab, 12)
    expect(lateral).toBeCloseTo(0.002633, 6)
    // a Single of one sheet in the same depth: half the shift
    const single = glassExit(p, d, n, PANE, depth)
    expect(single.clone().addScaledVector(d, -single.dot(d)).length()).toBeCloseTo(slab, 12)
  })

  it('clamps a pane seen edge on: a finite step, never longer than the depth over the clamped cosine', () => {
    const exit = glassExit(new Vector3(), new Vector3(1, 0, 0), new Vector3(0, 0, -1), 0.008, 0.024)
    expect([exit.x, exit.y, exit.z].every(Number.isFinite)).toBe(true)
    expect(exit.length()).toBeLessThanOrEqual(0.024 / EDGE_COS)
  })
})

describe('glassStart (v57)', () => {
  const theta = Math.PI / 4
  const d = new Vector3(Math.sin(theta), 0, -Math.cos(theta))
  const n = new Vector3(0, 0, -1)

  it('is on the near face, on the line the ray leaves by', () => {
    for (const p of [new Vector3(), new Vector3(1, 2, 3)]) {
      const [start, exit] = [glassStart, glassExit].map((of) => of(p, d, n, 2 * PANE, 0.024))
      expect(start.z).toBeCloseTo(p.z, 12)
      expect(exit.clone().sub(start).normalize().distanceTo(d)).toBeLessThan(1e-9)
    }
  })

  it('beside the frame, which the ray enters within the glass, it is still in the opening, where the far face is not', () => {
    const frame = 1
    const p = new Vector3(frame - 0.0005, 0, 0)
    expect(glassExit(p, d, n, 2 * PANE, 0.024).x).toBeGreaterThan(frame)
    expect(glassStart(p, d, n, 2 * PANE, 0.024).x).toBeLessThan(frame)
  })
})

describe('the outer pane', () => {
  // A Triple: three 4 mm sheets, 16 mm gaps; pane centres at -20, 0 and +20 mm.
  const depth = 3 * PANE + 2 * 0.016
  const half = PANE / 2
  const panes = [-0.02, 0, 0.02].map((z) => ({ z, half, depth }))

  it("of a Triple is the +Z sheet seen from +Z and the -Z sheet from -Z; the middle one never", () => {
    expect(panes.map((pane) => isOuterPane(pane, 1))).toEqual([false, false, true])
    expect(panes.map((pane) => isOuterPane(pane, -1))).toEqual([true, false, false])
  })

  it('of a one-pane unit is that pane, from both sides', () => {
    const one = { z: 0, half: 0.006, depth: 0.012 }
    expect([isOuterPane(one, 1), isOuterPane(one, -1)]).toEqual([true, true])
  })
})

describe('Schlick', () => {
  it('is F0 head on, 1 at grazing, and in between by (1 - cos)^5', () => {
    expect(schlick(1)).toBeCloseTo(GLASS_F0, 12)
    expect(schlick(0)).toBeCloseTo(1, 12)
    expect(schlick(0.5)).toBeCloseTo(0.04 + 0.96 / 32, 12)
    expect(schlick(Math.cos(Math.PI / 4))).toBeCloseTo(0.04 + 0.96 * (1 - Math.SQRT1_2) ** 5, 12)
  })
})

describe('the ray cone', () => {
  it('spreads 2 tan(fov / 2) / height per pixel', () => {
    expect(coneSpread(90, 1000)).toBeCloseTo(0.002, 12)
  })

  it('reads the mip whose texel matches the footprint', () => {
    // 1 mm a pixel at 10 m, a 1 m repeat, head on: 0.01 m of a 512-texel metre is 5.12 texels, log2 2.356
    const spread = 0.001
    expect(rayConeLod({ spread, distance: 10, repeat: 1, cosine: 1 })).toBeCloseTo(Math.log2(5.12), 12)
    // twice the repeat, one mip more; a slant of 60 degrees (cos 0.5), one more again
    expect(rayConeLod({ spread, distance: 10, repeat: 2, cosine: -0.5 })).toBeCloseTo(Math.log2(5.12) + 2, 12)
    // never past the grazing floor (cos 0.2)
    expect(rayConeLod({ spread, distance: 10, repeat: 1, cosine: 0.01 })).toBeCloseTo(Math.log2(5.12 / 0.2), 12)
    // close up the footprint is under a texel: mip 0
    expect(rayConeLod({ spread, distance: 0.1, repeat: 1, cosine: 1 })).toBe(0)
  })

  it("adds a rough pane's reflection blur", () => {
    const sharp = rayConeLod({ spread: 0.001, distance: 10, repeat: 1, cosine: 1 })
    const rough = rayConeLod({ spread: 0.001, distance: 10, repeat: 1, cosine: 1, roughness: 0.3, reflected: 5 })
    expect(rough - sharp).toBeCloseTo(Math.log2(1 + 8 * 0.3 * 5), 12)
  })
})
