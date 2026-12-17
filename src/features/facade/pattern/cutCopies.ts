// v36 (SPEC v36 rule 7): the cut copies. A copy that crosses the face's (or band's) edge, or with "cut" an opening's
// clear rectangle, is drawn as its own geometry: each part, placed on the face, less everything outside the face (or
// band) and inside the clear rectangles, all extruded through the depth. Manifold caps every cut, so a cut copy is
// still a closed solid. Pieces are kept by their part, their placement (to 0.1 mm) and the cutters they met.
//
// At most CUT_COPIES_MAX copies of a face are cut; the rest are dropped and not drawn. The card learns how many from
// `cutPlan(drawnCopies(pattern, face, placeCopies(pattern, face))).dropped` (pure, no store; drawnCopies is in
// patternDraw): the same numbers PatternFace draws from.
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from 'three'
import { PATTERN_CUT_MAX } from '../../../core/constants'
import { cutGeometry } from '../../../core/csg'
import type { CellPart, FacadePattern } from '../../../core/types'
import { clearOf, type FaceRect, type PatternFace } from './drivers'
import { shownRect } from './outerBoxes'
import { partGeometry, partKey, setUvs, uvModeOf } from './partGeometry'
import type { Copy } from './placeCopies'

/** The most copies of one face drawn cut (the card warns past the same number). */
export const CUT_COPIES_MAX = PATTERN_CUT_MAX
/** How far the cutters reach beyond the face and out of it, metres: past any part (sizes and offsets are at most 3 m). */
const REACH = 20
/** A placement is keyed to this, metres (0.1 mm). */
const KEY_STEP = 1e-4
/**
 * How much of cut pieces is kept, bytes of attribute data (CPU memory: pieces are never on the GPU, each face's are
 * merged before drawing), the least recently used going first. A box's piece is about 1.2 kB and a cylinder's 6 kB, so
 * about 35 000 box pieces or 7 800 cylinder pieces fit: every piece of a face's most cut copies (2 000) of up to 17
 * box parts, or 3 cylinder parts, so redrawing such a face never misses its own. Faces cut more than that are cut
 * again in part when redrawn.
 */
export const CUT_CACHE_BYTES = 48 * 1024 * 1024
/** What one kept piece costs beyond its arrays: its key and its place in the cache. */
const ENTRY_BYTES = 256

/** The copies cut, the first CUT_COPIES_MAX clipped ones in the layout's order, and how many clipped ones are dropped. */
export function cutPlan(copies: readonly Copy[]): { cut: Copy[]; dropped: number } {
  const clipped = copies.filter((copy) => copy.clipped)
  return { cut: clipped.slice(0, CUT_COPIES_MAX), dropped: Math.max(0, clipped.length - CUT_COPIES_MAX) }
}

/** What a cut copy keeps: the shown rectangle (the band within the face, below any cut height), less the clear rectangles. */
export interface ClipRegion {
  shown: FaceRect
  clears: FaceRect[]
}

/** A pattern's clip region on a face, its top lowered to `top` when given. Clear rectangles count only when cut at openings. */
export function clipRegion(pattern: FacadePattern, face: PatternFace, top = Infinity): ClipRegion {
  const shown = shownRect(pattern, face) ?? { x0: 0, y0: 0, x1: 0, y1: 0 }
  return { shown: { ...shown, y1: Math.min(shown.y1, top) }, clears: pattern.atOpenings === 'cut' ? face.openings.map(clearOf) : [] }
}

/** The rectangles a cut takes away: the four sides beyond the shown rectangle, and the clear rectangles. */
function cutterRects({ shown, clears }: ClipRegion): FaceRect[] {
  const { x0, y0, x1, y1 } = shown
  return [
    { x0: x0 - REACH, y0: y0 - REACH, x1: x0, y1: y1 + REACH },
    { x0: x1, y0: y0 - REACH, x1: x1 + REACH, y1: y1 + REACH },
    { x0, y0: y0 - REACH, x1, y1: y0 },
    { x0, y0: y1, x1, y1: y1 + REACH },
    ...clears,
  ]
}

/** A rectangle extruded through the depth, as a closed box. */
function prism(r: FaceRect): BufferGeometry {
  return new BoxGeometry(r.x1 - r.x0, r.y1 - r.y0, 2 * REACH).translate((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, 0)
}

const round = (value: number) => Math.round(value / KEY_STEP)
const meets = (a: FaceRect, b: FaceRect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

/** Kept pieces, oldest use first; null is a piece with nothing left (or one manifold refused). */
const cache = new Map<string, { piece: BufferGeometry | null; bytes: number }>()
let cacheBytes = 0

/** What a kept piece costs: its arrays' bytes and ENTRY_BYTES. */
export function pieceBytes(piece: BufferGeometry | null): number {
  let bytes = ENTRY_BYTES
  if (!piece) return bytes
  for (const attribute of Object.values(piece.attributes)) bytes += (attribute.array as ArrayLike<number> & { byteLength: number }).byteLength
  return bytes + (piece.index?.array.byteLength ?? 0)
}

function remember(key: string, piece: BufferGeometry | null): BufferGeometry | null {
  const bytes = pieceBytes(piece)
  cache.set(key, { piece, bytes })
  cacheBytes += bytes
  for (const [old, entry] of cache) {
    if (cacheBytes <= CUT_CACHE_BYTES || old === key) break
    entry.piece?.dispose()
    cache.delete(old)
    cacheBytes -= entry.bytes
  }
  return piece
}

const _box = new Box3()

/** A placed part's key in the cache, and the cutters its box (its unit box placed) meets. */
function pieceOf(part: CellPart, placement: Matrix4, region: ClipRegion): { key: string; met: FaceRect[] } {
  const box = _box.copy(partGeometry(part).boundingBox!).applyMatrix4(placement)
  const extent: FaceRect = { x0: box.min.x, y0: box.min.y, x1: box.max.x, y1: box.max.y }
  const met = cutterRects(region).filter((r) => meets(extent, r))
  return { key: [partKey(part), ...placement.elements.map(round), ...met.flatMap((r) => [r.x0, r.y0, r.x1, r.y1].map(round))].join(','), met }
}

/** A kept piece, as a use (it becomes the newest); undefined when it is not kept. */
function kept(key: string): BufferGeometry | null | undefined {
  const entry = cache.get(key)
  if (!entry) return undefined
  cache.delete(key)
  cache.set(key, entry)
  return entry.piece
}

/** cutPiece's answer when it is kept (no manifold needed), else undefined. */
export const cachedPiece = (part: CellPart, placement: Matrix4, region: ClipRegion): BufferGeometry | null | undefined =>
  kept(pieceOf(part, placement, region).key)

/**
 * One part of one copy, cut (SPEC v36 rule 7): its solid placed by `placement` (face-local: the copy's matrix times the
 * part's), less the region's cutters it meets. Face-local, unindexed, with normals and coordinates (the cap faces take
 * them as the part's own faces would: metres, or a brick's or a sheet's fixed point). Null when nothing is left, or
 * when manifold refuses the solid (a prism whose outline crosses itself). Needs manifold loaded (loadManifold) unless
 * the piece is kept. The piece is shared through the cache: copy it before changing it.
 */
export function cutPiece(part: CellPart, placement: Matrix4, region: ClipRegion): BufferGeometry | null {
  const { key, met } = pieceOf(part, placement, region)
  const piece = kept(key)
  if (piece !== undefined) return piece
  const placed = partGeometry(part).clone().applyMatrix4(placement)
  if (met.length === 0) return remember(key, placed)
  const cutters = met.map(prism)
  const cut = cutGeometry(placed, cutters, { cutFaceGroup: 1 })
  for (const cutter of [placed, ...cutters]) cutter.dispose()
  if (cut instanceof Error || cut.getAttribute('position').count === 0) {
    if (!(cut instanceof Error)) cut.dispose()
    return remember(key, null)
  }
  // The caps the cutters opened (group 1) take the part's own kind of coordinates; then the piece is one material's.
  const opened = new Set<number>()
  for (const { start, count, materialIndex } of cut.groups) {
    if (materialIndex === 1) for (let t = start / 3; t < (start + count) / 3; t++) opened.add(t)
  }
  const mode = uvModeOf(part)
  if (mode !== 'metres') setUvs(cut, mode, [1, 1, 1], (t) => opened.has(t))
  cut.clearGroups()
  return remember(key, cut)
}

/** How many pieces are kept, and their bytes, for the tests. */
export const cutCacheSize = () => cache.size
export const cutCacheBytes = () => cacheBytes

/**
 * Pieces of one part, each painted its copy's colour, as one geometry (positions, normals, coordinates, colours); null
 * when there are none. v38 (SPEC v38 rule 1): a piece with a `place` matrix (a copy on a bent face, rigid) is moved by
 * it, its normals turned with it.
 */
export function mergePieces(pieces: readonly { piece: BufferGeometry; color: readonly [number, number, number]; place?: Matrix4 }[]): BufferGeometry | null {
  if (pieces.length === 0) return null
  const total = pieces.reduce((sum, { piece }) => sum + piece.getAttribute('position').count, 0)
  const position = new Float32Array(total * 3)
  const normal = new Float32Array(total * 3)
  const uv = new Float32Array(total * 2)
  const color = new Float32Array(total * 3)
  const point = new Vector3()
  const turn = new Matrix3()
  let at = 0
  for (const { piece, color: [r, g, b], place } of pieces) {
    const count = piece.getAttribute('position').count
    position.set(piece.getAttribute('position').array as Float32Array, at * 3)
    normal.set(piece.getAttribute('normal').array as Float32Array, at * 3)
    if (place) {
      turn.getNormalMatrix(place)
      for (let i = at; i < at + count; i++) {
        point.fromArray(position, i * 3).applyMatrix4(place).toArray(position, i * 3)
        point.fromArray(normal, i * 3).applyMatrix3(turn).normalize().toArray(normal, i * 3)
      }
    }
    uv.set(piece.getAttribute('uv').array as Float32Array, at * 2)
    for (let i = 0; i < count; i++) color.set([r, g, b], (at + i) * 3)
    at += count
  }
  const merged = new BufferGeometry()
  merged.setAttribute('position', new BufferAttribute(position, 3))
  merged.setAttribute('normal', new BufferAttribute(normal, 3))
  merged.setAttribute('uv', new BufferAttribute(uv, 2))
  merged.setAttribute('color', new BufferAttribute(color, 3))
  merged.computeBoundingSphere()
  return merged
}
