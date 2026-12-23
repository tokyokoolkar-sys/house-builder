// v51 phase 5 (SPEC v51 rule 18, END-LIST 30): the dormers' cut and the floor's outlines on the safe grid. On plain
// metres the clipper threw or was silently wrong on a turned outline now and then: of 3,600 angles, on 149 for the floor
// here and on 312 for the slope.
import polygonClipping from 'polygon-clipping'
import { describe, expect, it } from 'vitest'
import { clearOfBeside } from '../features/floors/slab'
import { columnsOf } from '../features/roofs/meshChecks'
import { roofGeometry } from '../features/roofs/roofGeometry'
import { newRoof } from '../features/roofs/room'
import { toolChoices } from '../features/roofs/toolChoices'
import { signedArea } from './geometry'
import { cleaned, safeGrid } from './safeClip'
import type { Vec2 } from './types'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }]
/** Off the origin and turned `k` tenths of a degree. */
const turnedBy = (k: number) => {
  const [cos, sin] = [Math.cos((k * Math.PI) / 1800), Math.sin((k * Math.PI) / 1800)]
  const at = ({ x, z }: Vec2): Vec2 => ({ x: (x + 0.37) * cos - (z - 1.13) * sin, z: (x + 0.37) * sin + (z - 1.13) * cos })
  return (ring: readonly Vec2[]) => ring.map(at)
}
const ANGLES = Array.from({ length: 450 }, (_, i) => i * 8)
const areaOf = (ring: readonly Vec2[]) => Math.abs(signedArea(ring))

describe('clipping on the safe grid, at any angle', () => {
  it('keeps a floor grown over a wall off the floor beside it', () => {
    const off = ANGLES.filter((k) => {
      const t = turnedBy(k)
      const ring = clearOfBeside(t(rect(0, 0, 4, 3)), t(rect(0, 0, 4.075, 3)), [t(rect(4, 1, 7, 2)), t(rect(4, 1.7, 7, 5))])
      return Math.abs(areaOf(ring) - (4.075 * 3 - 0.075 * 2)) > 1e-4
    })
    expect(off).toEqual([])
  })

  it('takes holes out of a slope, one along its side and two that touch, every corner given put back where it was', () => {
    const [slope, holes] = [rect(-5.075, -0.3, 0, 6.3), [rect(-5.075, 1, -2, 2.4), rect(-3, 2.4, -1, 3.6), rect(-1, 4, 0, 5)]]
    for (const k of ANGLES) {
      const t = turnedBy(k)
      const given = [slope, ...holes].flatMap(t)
      const { onGrid, back } = safeGrid([t(slope)], holes.map(t))
      const left = polygonClipping.difference([onGrid(t(slope))], ...holes.map((hole) => [onGrid(t(hole))])).map((polygon) => polygon.map((ring) => cleaned(back(ring))))
      const area = left.reduce((sum, [outer, ...inner]) => sum + areaOf(outer) - inner.reduce((all, ring) => all + areaOf(ring), 0), 0)
      expect(area).toBeCloseTo(5.075 * 6.6 - 3.075 * 1.4 - 2 * 1.2 - 1, 9)
      expect(left.flat(2).filter((p) => Math.min(...given.map((q) => Math.hypot(p.x - q.x, p.z - q.z))) > 1e-12)).toEqual([])
    }
  })

  it('opens a turned roof where its dormers stand', () => {
    const holes = [rect(-4, 1, -2, 2.4), rect(-4, 2.4, -3, 3.6)]
    for (const k of ANGLES.filter((_, i) => i % 5 === 0)) {
      const t = turnedBy(k)
      const nodes = t(rect(-5, 0, 0, 6))
      const roof = { ...newRoof('r', { nodes, bulges: [0, 0, 0, 0] }, { ...toolChoices(), levelId: 'ground', style: 'shed' }), pitchDeg: 25 }
      const over = columnsOf(roofGeometry(roof, 3, false, undefined, [], holes.map(t)))
      const [first, second, beside] = t([{ x: -3.1, z: 1.7 }, { x: -3.4, z: 3 }, { x: -1.5, z: 3 }]).map(over)
      expect([k, first, second, beside === null]).toEqual([k, null, null, false])
    }
  })
})
