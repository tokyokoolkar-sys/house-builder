// A curved wall's pattern runs at its true scale on both faces (SPEC v19 rule 3): u along a face is the arc length
// along that face, at its own radius, not the middle line's.
import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Wall } from '../../core/types'
import { arcOf } from './arc'
import { prismSurfaces, wallPrisms } from './footprint'
import { wallJoins } from './joins'

const RADIUS = 3
/** A quarter circle round the origin, from (3, 0) to (0, 3); its bulge is the arc's rise over the chord. */
const wall: Wall = {
  id: 'w',
  levelId: 'ground',
  a: { x: RADIUS, z: 0 },
  b: { x: 0, z: RADIUS },
  bulge: RADIUS * (1 - Math.SQRT1_2),
  finish: { left: { kind: 'brick', color: 'sage' }, right: { kind: 'brick', color: 'ink' } },
}

/** Each face's u span and its radius (all its corners stand at one). */
function faces() {
  const prisms = wallPrisms(wall, [], WALL_HEIGHT, wallJoins([wall]).get('w')!)
  return prismSurfaces(prisms, wall)
    .filter((surface) => surface.finish.color !== 'chalk')
    .map((surface) => {
      const us = surface.uvs.filter((_, i) => i % 2 === 0)
      const radii = surface.positions.flatMap((_, i) => (i % 3 === 0 ? [Math.hypot(surface.positions[i], surface.positions[i + 2])] : []))
      return { span: Math.max(...us) - Math.min(...us), radius: Math.min(...radii), farthest: Math.max(...radii) }
    })
}

describe('a quarter-circle wall’s pattern', () => {
  it('is a quarter circle of radius 3 round the origin', () => {
    const arc = arcOf(wall)!
    expect(arc.radius).toBeCloseTo(RADIUS, 9)
    expect(Math.abs(arc.sweep)).toBeCloseTo(Math.PI / 2, 9)
  })

  it('spans the outer face’s own arc length in u, and the inner face’s, to 0.5%', () => {
    const both = faces()
    expect(both).toHaveLength(2)
    for (const { span, radius, farthest } of both) {
      // Each face stands at its own radius, half a wall out from the middle line or in from it.
      expect(farthest - radius).toBeLessThan(1e-6)
      expect(Math.abs(radius - RADIUS)).toBeCloseTo(WALL_THICKNESS / 2, 6)
      const arcLength = (Math.PI / 2) * radius
      expect(Math.abs(span - arcLength) / arcLength).toBeLessThan(0.005)
    }
  })
})

describe('a wall’s pattern up its faces (SPEC v43 J2)', () => {
  it('counts v from the house’s ground: lifted by the height the wall stands at', () => {
    const prisms = wallPrisms(wall, [], WALL_HEIGHT, wallJoins([wall]).get('w')!)
    // The two faces (the chalk surface holds the flat top too, laid along and across).
    const faces = prismSurfaces(prisms, wall, undefined, 3.1).filter((surface) => surface.finish.color !== 'chalk')
    expect(faces).toHaveLength(2)
    for (const surface of faces) {
      const ys = surface.positions.filter((_, i) => i % 3 === 1)
      surface.uvs.filter((_, i) => i % 2 === 1).forEach((v, i) => expect(v).toBeCloseTo(ys[i] + 3.1, 9))
    }
  })
})
