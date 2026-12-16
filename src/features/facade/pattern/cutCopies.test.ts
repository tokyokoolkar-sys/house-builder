import { Matrix4 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { FACADE_CLEAR } from '../../../core/constants'
import { loadManifold, solidInfo } from '../../../core/csg'
import { cachedPiece, clipRegion, CUT_CACHE_BYTES, CUT_COPIES_MAX, cutCacheBytes, cutCacheSize, cutPiece, cutPlan, mergePieces, pieceBytes, type ClipRegion } from './cutCopies'
import { BRICK_UV, copyMatrix, partMatrix } from './partGeometry'
import { copy, part, pattern } from './patternTestKit'

beforeAll(async () => {
  await loadManifold()
})

/** A 4 × 3 face, an opening's clear rectangle from x 1 to 2 and y 1 to 2. */
const region: ClipRegion = { shown: { x0: 0, y0: 0, x1: 4, y1: 3 }, clears: [{ x0: 1, y0: 1, x1: 2, y1: 2 }] }
/** A 0.2 × 0.1 × 0.1 box (0.002 m³), its copy centred at (x, y) on the face. */
const placed = (x: number, y: number, over = {}) => {
  const p = part(over)
  return { p, matrix: copyMatrix(copy({ x, y }), 0.05).multiply(partMatrix(p)) }
}
const volumeOf = (geometry: NonNullable<ReturnType<typeof cutPiece>>) => {
  const info = solidInfo(geometry)
  if (info instanceof Error) throw info
  return info
}

describe('cut copies (SPEC v36 rule 7)', () => {
  it('keeps at most CUT_CACHE_BYTES of pieces, the least recently used going first', () => {
    // Cylinders (6 kB each) placed clear of every cutter: kept whole, with no manifold work.
    const open: ClipRegion = { shown: { x0: -1000, y0: -1000, x1: 1000, y1: 1000 }, clears: [] }
    const cylinder = part({ kind: 'cylinder' })
    const at = (i: number) => copyMatrix(copy({ x: (i % 100) * 0.5, y: Math.floor(i / 100) * 0.5 }), 0).multiply(partMatrix(cylinder))
    const one = pieceBytes(cutPiece(cylinder, at(0), open))
    const fit = Math.floor(CUT_CACHE_BYTES / one)
    for (let i = 1; i < fit + 500; i++) cutPiece(cylinder, at(i), open)
    expect(cutCacheBytes()).toBeLessThanOrEqual(CUT_CACHE_BYTES)
    expect(cachedPiece(cylinder, at(0), open)).toBeUndefined()
    expect(cachedPiece(cylinder, at(fit + 499), open)).not.toBeUndefined()
    // What fits: about 7 800 cylinder pieces.
    expect(fit).toBeGreaterThan(7500)
    expect(fit).toBeLessThan(8500)
  })

  it('keeps every piece of a typical face’s most cut copies: 2 000 copies of nine boxes, cut, redraw without a miss', () => {
    const parts = Array.from({ length: 9 }, (_, i) => part({ x: (i % 3) * 0.06 - 0.06, y: Math.floor(i / 3) * 0.06 - 0.06, sx: 0.05, sy: 0.05, sz: 0.05 }))
    // Every copy half over the face's left edge, so every piece is cut by manifold.
    const edge: ClipRegion = { shown: { x0: 0, y0: 0, x1: 100, y1: 1000 }, clears: [] }
    const placements = Array.from({ length: CUT_COPIES_MAX }, (_, i) => copyMatrix(copy({ x: 0.0001 * (i % 7), y: i * 0.3 }), 0))
    for (const copyAt of placements) for (const p of parts) cutPiece(p, copyAt.clone().multiply(partMatrix(p)), edge)
    let missed = 0
    for (const copyAt of placements) for (const p of parts) if (cachedPiece(p, copyAt.clone().multiply(partMatrix(p)), edge) === undefined) missed++
    expect(missed).toBe(0)
  }, 60_000)

  it('gives a kept piece without manifold, and undefined for one not kept', () => {
    const { p, matrix } = placed(0.987, 1.5)
    expect(cachedPiece(p, matrix, region)).toBeUndefined()
    const piece = cutPiece(p, matrix, region)
    expect(cachedPiece(p, matrix, region)).toBe(piece)
  })

  it('a copy half over an opening is a closed solid of half the part', () => {
    const { p, matrix } = placed(1, 1.5)
    const piece = cutPiece(p, matrix, region)!
    const info = volumeOf(piece)
    expect(info.volume).toBeCloseTo(0.001, 8)
    expect(info.genus).toBe(0)
    piece.computeBoundingBox()
    expect(piece.boundingBox!.max.x).toBeCloseTo(1, 9)
  })

  it('a copy crossing the face’s edge is cut there, capped', () => {
    const { p, matrix } = placed(4, 0.5)
    const info = volumeOf(cutPiece(p, matrix, region)!)
    expect(info.volume).toBeCloseTo(0.001, 8)
  })

  it('a turned copy across a corner keeps only what lies on the face', () => {
    const p = part({ sx: 0.4, sy: 0.4, sz: 0.1 })
    const matrix = copyMatrix(copy({ x: 0, y: 0, turn: 30 }), 0).multiply(partMatrix(p))
    const piece = cutPiece(p, matrix, region)!
    piece.computeBoundingBox()
    expect(piece.boundingBox!.min.x).toBeGreaterThanOrEqual(-1e-6)
    expect(piece.boundingBox!.min.y).toBeGreaterThanOrEqual(-1e-6)
    expect(volumeOf(piece).genus).toBe(0)
  })

  it('a copy wholly inside a clear rectangle leaves nothing; one meeting no cutter is the part, whole', () => {
    const inside = placed(1.5, 1.5)
    expect(cutPiece(inside.p, inside.matrix, region)).toBeNull()
    const { p, matrix } = placed(3, 0.5)
    expect(volumeOf(cutPiece(p, matrix, region)!).volume).toBeCloseTo(0.002, 8)
  })

  it('caps take the part’s own kind of coordinates: a brick is one brick throughout', () => {
    const { p, matrix } = placed(1, 1.5, { material: { kind: 'brick', color: '#b5603c' } })
    const uv = cutPiece(p, matrix, region)!.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeCloseTo(BRICK_UV[0], 6)
      expect(uv.getY(i)).toBeCloseTo(BRICK_UV[1], 6)
    }
  })

  it('is kept by part, placement (to 0.1 mm) and the cutters it meets', () => {
    const { p, matrix } = placed(1, 2.5)
    const first = cutPiece(p, matrix, region)
    const size = cutCacheSize()
    expect(cutPiece(p, matrix.clone().premultiply(new Matrix4().makeTranslation(0.00001, 0, 0)), region)).toBe(first)
    expect(cutCacheSize()).toBe(size)
    expect(cutPiece(p, matrix.clone().premultiply(new Matrix4().makeTranslation(0.001, 0, 0)), region)).not.toBe(first)
  })
})

describe('the clip region', () => {
  it('is the band within the face; clear rectangles count only when cut at openings', () => {
    const face = { length: 4, height: 3, openings: [{ x0: 1, y0: 1, x1: 2, y1: 2 }] }
    expect(clipRegion(pattern(), face).clears).toEqual([])
    const cut = clipRegion(pattern({ atOpenings: 'cut', band: { x0: -1, x1: 2, y0: 0.5, y1: 9 } }), face)
    expect(cut.shown).toEqual({ x0: 0, y0: 0.5, x1: 2, y1: 3 })
    expect(cut.clears).toEqual([{ x0: 1 - FACADE_CLEAR, y0: 1 - FACADE_CLEAR, x1: 2 + FACADE_CLEAR, y1: 2 + FACADE_CLEAR }])
    expect(clipRegion(pattern(), face, 1.2).shown.y1).toBe(1.2)
  })
})

describe('the cap on cut copies', () => {
  it('cuts the first CUT_COPIES_MAX clipped copies and drops the rest', () => {
    const copies = Array.from({ length: CUT_COPIES_MAX + 510 }, (_, i) => copy({ x: i, clipped: i >= 10 }))
    const plan = cutPlan(copies)
    expect(plan.cut).toHaveLength(CUT_COPIES_MAX)
    expect(plan.cut[0].x).toBe(10)
    expect(plan.dropped).toBe(500)
    expect(cutPlan(copies.slice(0, 100)).dropped).toBe(0)
  })

  it('merges a part’s pieces into one geometry, each piece in its copy’s colour', () => {
    const a = cutPiece(placed(1, 1.5).p, placed(1, 1.5).matrix, region)!
    const b = cutPiece(placed(4, 0.5).p, placed(4, 0.5).matrix, region)!
    const merged = mergePieces([
      { piece: a, color: [1, 0, 0] },
      { piece: b, color: [0, 0, 1] },
    ])!
    const count = a.getAttribute('position').count
    expect(merged.getAttribute('position').count).toBe(count + b.getAttribute('position').count)
    const color = merged.getAttribute('color')
    expect([color.getX(0), color.getZ(0)]).toEqual([1, 0])
    expect([color.getX(count), color.getZ(count)]).toEqual([0, 1])
    expect(mergePieces([])).toBeNull()
  })
})
