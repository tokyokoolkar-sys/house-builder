import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import type { FurnitureKind } from '../../core/types'
import { furnitureGeometry, type GeometryInput } from './furnitureGeometry'
import { FURNITURE_KINDS, FURNITURE_KIND_IDS } from './furnitureKinds'

/** the body's faces may be missed by a millimetre (SPEC v18 rule 6: every part inside the body, 1 mm) */
const TOL = 0.001

/** the sizes a kind is drawn at: its default, and each limit of each size it has */
function cases(kind: FurnitureKind): GeometryInput[] {
  const info = FURNITURE_KINDS[kind]
  const base = { kind, width: info.width, depth: info.depth, height: info.height }
  const out: GeometryInput[] = [base]
  for (const size of ['width', 'depth', 'height'] as const) {
    for (const value of info.limits?.[size] ?? []) out.push({ ...base, [size]: value })
  }
  return out
}

/** how many vertices lie outside the body box, or are not finite numbers */
function escapes(g: BufferGeometry, w: number, d: number, h: number): number {
  const p = g.getAttribute('position')
  let bad = 0
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    if (![x, y, z].every(Number.isFinite)) bad++
    else if (x < -w / 2 - TOL || x > w / 2 + TOL) bad++
    else if (y < -TOL || y > h + TOL) bad++
    else if (z < -d / 2 - TOL || z > d / 2 + TOL) bad++
  }
  return bad
}

const triangles = (g: BufferGeometry): number => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3

describe('furnitureGeometry (SPEC v18 rule 6)', () => {
  it.each(FURNITURE_KIND_IDS)('%s: finite, inside its body, with normals, memoised', (kind) => {
    for (const piece of cases(kind)) {
      const g = furnitureGeometry(piece)
      expect(g.getAttribute('position')).toBeDefined()
      expect(g.getAttribute('normal')).toBeDefined()
      expect(escapes(g, piece.width, piece.depth, piece.height)).toBe(0)
      expect(furnitureGeometry({ ...piece })).toBe(g)
    }
  })

  it('an unknown kind is a plain box of its body', () => {
    const piece = { kind: 'mystery' as FurnitureKind, width: 1, depth: 1, height: 1 }
    const g = furnitureGeometry(piece)
    expect(g.getAttribute('position').count).toBe(24)
    expect(escapes(g, 1, 1, 1)).toBe(0)
  })

  it('a run with its sink and hob has more triangles than a bare run', () => {
    const run = { kind: 'kitchen-run' as const, width: 2.4, depth: 0.6, height: 0.9 }
    const bare = furnitureGeometry(run)
    const marked = furnitureGeometry({ ...run, marks: [{ kind: 'sink', at: 0.6 }, { kind: 'hob', at: 1.6 }] })
    expect(triangles(marked)).toBeGreaterThan(triangles(bare))
    expect(marked).not.toBe(bare)
  })

  it('a longer run with more doors draws more', () => {
    const short = furnitureGeometry({ kind: 'kitchen-run', width: 0.6, depth: 0.6, height: 0.9 })
    const long = furnitureGeometry({ kind: 'kitchen-run', width: 3.0, depth: 0.6, height: 0.9 })
    expect(triangles(long)).toBeGreaterThan(triangles(short))
  })

  it('a double bed stays modest', () => {
    const bed = furnitureGeometry({ kind: 'bed-double', width: 1.2, depth: 2, height: 1 })
    expect(triangles(bed)).toBeLessThan(1500)
  })
})
