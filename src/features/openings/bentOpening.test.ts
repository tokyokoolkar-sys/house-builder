// The bent parts of a glass opening on a curved wall, and the rules and presets around them.
import { describe, expect, it } from 'vitest'
import { OPENING_END_MARGIN, OPENING_PRESETS, OPENING_PRESETS_LIST, WALL_THICKNESS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, OpeningSpec, Wall } from '../../core/types'
import { arcOf } from '../walls/arc'
import { bendsWithWall } from './spec'
import { bentOpeningParts } from './bentOpening'
import { FRAME_DEPTH, openingParts } from './openingModel'
import { ghostDepth, specProblem } from './placement'
import { fitToWall } from './spec'

const RADIUS = 6 / Math.PI
const straight = (length: number): Wall => ({
  id: 'w',
  levelId: 'ground',
  a: { x: 0, z: 0 },
  b: { x: length, z: 0 },
  bulge: 0,
  finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
})
/** a 6 m wall bent to a half circle */
const half: Wall = { ...straight(2 * RADIUS), bulge: RADIUS }
const docOn = (wall: Wall): HouseDoc => {
  const doc = emptyDoc()
  doc.walls[wall.id] = wall
  return doc
}
const glass = (patch: Partial<OpeningSpec> = {}): OpeningSpec => ({ ...structuredClone(OPENING_PRESETS.windowSmall), ...patch })

const radiiOf = (wall: Wall, positions: number[]) => {
  const { center } = arcOf(wall)!
  const out: number[] = []
  for (let i = 0; i < positions.length; i += 3) out.push(Math.hypot(positions[i] - center.x, positions[i + 2] - center.z))
  return out
}

describe('the glassWall preset', () => {
  it('is a modern glass wall, 3 m wide, 3 panes across, sill 0', () => {
    expect(OPENING_PRESETS_LIST).toContain('glassWall')
    expect(OPENING_PRESETS.glassWall).toMatchObject({ fill: 'glass', style: 'modern', sill: 0, width: 3, panes: { across: 3, down: 1 } })
    expect(OPENING_PRESETS.glassWall.height).toBe(2.6)
  })

  it('takes the wall top for its height when placed on a wall', () => {
    const doc = docOn(straight(6))
    expect(fitToWall(doc, doc.walls.w, 'glassWall', OPENING_PRESETS.glassWall).height).toBe(3)
  })

  it('keeps a height the user changed, and other presets as they are', () => {
    const doc = docOn(straight(6))
    const edited = { ...OPENING_PRESETS.glassWall, height: 2 }
    expect(fitToWall(doc, doc.walls.w, 'glassWall', edited).height).toBe(2)
    expect(fitToWall(doc, doc.walls.w, 'door', OPENING_PRESETS.door)).toEqual(OPENING_PRESETS.door)
  })
})

describe('rules for glass on a curve', () => {
  const wide = glass({ width: 6 - 2 * OPENING_END_MARGIN, sill: 0, height: 2.6 })

  it('accepts glass over the whole half-circle wall less the end margins', () => {
    expect(specProblem(docOn(half), 'w', wide, 3)).toBeNull()
  })

  it('takes the same width as a bare hole or a door, which bend with the curve too (SPEC v16 rule 7)', () => {
    expect(specProblem(docOn(half), 'w', { ...wide, fill: 'none' }, 3)).toBeNull()
  })

  it('still keeps glass off the wall ends', () => {
    expect(specProblem(docOn(half), 'w', { ...wide, width: 5.9 }, 3)).toBe('Too close to the wall end')
  })

  it('draws the ghost box no deeper than a frame for bending glass', () => {
    expect(ghostDepth(half, 3, 5.8, true)).toBe(FRAME_DEPTH)
    expect(ghostDepth(half, 3, 5.8)).toBeGreaterThan(FRAME_DEPTH)
  })

  it('exports the predicate beside the spec rules', () => {
    expect(bendsWithWall(OPENING_PRESETS.windowSmall)).toBe(true)
  })
})

describe('bentOpeningParts', () => {
  const spec = glass({ width: 5.8, sill: 0, height: 2.4, panes: { across: 3, down: 2 }, style: 'modern' })
  const parts = bentOpeningParts(half, spec, 3)

  it('has the same parts as the flat opening, in the same order', () => {
    expect(parts.map((p) => p.material)).toEqual(openingParts(spec, false).map((p) => p.material))
  })

  it('lays every vertex of every part within the wall depth of the arc', () => {
    for (const part of parts) {
      for (const r of radiiOf(half, part.positions)) {
        expect(Math.abs(r - RADIUS)).toBeLessThanOrEqual(FRAME_DEPTH / 2 + 1e-6)
      }
    }
  })

  it('bends the glass: a smooth pane on the arc, with normals pointing along the radius', () => {
    const pane = parts.find((p) => p.material === 'glass')!
    // Thin: both sheets within half a glass thickness of the arc, so no flat chord.
    for (const r of radiiOf(half, pane.positions)) expect(Math.abs(r - RADIUS)).toBeLessThanOrEqual(0.005 + 1e-6)
    expect(pane.positions.length / 3).toBeGreaterThan(40)
    const { center } = arcOf(half)!
    for (let i = 0; i < pane.positions.length; i += 3) {
      const [nx, nz] = [pane.normals[i], pane.normals[i + 2]]
      if (Math.abs(nx) + Math.abs(nz) < 1e-9) continue // an edge cap facing up or down
      // A face normal is radial there (smooth along the arc), unless it is one of the glass's thin ends.
      const radial = { x: pane.positions[i] - center.x, z: pane.positions[i + 2] - center.z }
      const along = (nx * radial.x + nz * radial.z) / Math.hypot(radial.x, radial.z)
      expect(Math.abs(along) > 0.99 || Math.abs(along) < 0.1).toBe(true)
    }
  })

  it('stands the upright bars at equal arc lengths, square to the arc', () => {
    const modernBar = parts.filter((p) => p.material === 'frame')
    // jambs, head, bottom rail, 1 crossbar, 2 uprights
    expect(modernBar).toHaveLength(7)
    const uprights = modernBar.slice(-2)
    const { center } = arcOf(half)!
    const angles = uprights.map((bar) => {
      // The bar's middle in plan, by averaging its vertices.
      let x = 0
      let z = 0
      const count = bar.positions.length / 3
      for (let i = 0; i < bar.positions.length; i += 3) {
        x += bar.positions[i]
        z += bar.positions[i + 2]
      }
      return Math.atan2(z / count - center.z, x / count - center.x)
    })
    // The glass runs w − 2·0.03 = 5.74 m; bars sit at a third and two thirds of it, so 1.913 m apart on a 1.91 m circle.
    const step = Math.abs(angles[1] - angles[0]) * RADIUS
    expect(step).toBeCloseTo((5.8 - 2 * 0.03) / 3, 2)
    // Upright: no vertex of an upright bar leans, each x/z pair stays at one radius band.
    for (const bar of uprights) {
      const ys = new Set<number>()
      for (let i = 1; i < bar.positions.length; i += 3) ys.add(Math.round(bar.positions[i] * 1e6))
      expect(ys.size).toBe(2)
    }
  })

  it('adds a ledge that overhangs the wall on a classic window', () => {
    const classic = bentOpeningParts(half, glass({ width: 3, style: 'classic' }), 3)
    const flat = openingParts(glass({ width: 3, style: 'classic' }), false)
    expect(classic).toHaveLength(flat.length)
    const ledge = classic.find((p, i) => flat[i].size[1] === 0.03 && p.material === 'frame')!
    const radii = radiiOf(half, ledge.positions)
    expect(Math.max(...radii)).toBeCloseTo(RADIUS + WALL_THICKNESS / 2 + 0.05, 6)
    expect(Math.min(...radii)).toBeCloseTo(RADIUS - WALL_THICKNESS / 2 - 0.05, 6)
  })

  it('is the flat opening on a straight wall: same boxes, to the vertex', () => {
    const wall = straight(6)
    const straightSpec = glass({ width: 3, sill: 0, height: 1.2, style: 'classic', panes: { across: 2, down: 2 } })
    const bent = bentOpeningParts(wall, straightSpec, 3)
    const flat = openingParts(straightSpec, false)
    expect(bent).toHaveLength(flat.length)
    bent.forEach((part, i) => {
      const [sx, sy, sz] = flat[i].size
      const [px, py, pz] = flat[i].position
      // Local z runs toward the wall's right face; on this wall's +x run that is world +z.
      const lo = [3 + px - sx / 2, py - sy / 2, pz - sz / 2]
      const hi = [3 + px + sx / 2, py + sy / 2, pz + sz / 2]
      for (let axis = 0; axis < 3; axis++) {
        const values = part.positions.filter((_, k) => k % 3 === axis)
        expect(Math.min(...values)).toBeCloseTo(lo[axis], 6)
        expect(Math.max(...values)).toBeCloseTo(hi[axis], 6)
      }
    })
  })
})
