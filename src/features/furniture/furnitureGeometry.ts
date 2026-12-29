// v18: a piece's drawn body (SPEC v18 rule 6). One merged geometry per piece, in the piece's own frame (x across, z back
// to front, y up), bottom at y = 0, centred on x and z, every part inside the w × d × h box. The per-kind massing is in
// geometry/kinds.ts. It is never mirrored here: the layer mirrors the mesh by `mirrored` (a scale of -1 on x).
// Geometries are memoised by their inputs and shared between pieces, so the layer never disposes them: the memo does, of
// one it drops (v52; three sends it to the graphics card again should a piece still be drawn with it).
import type { BufferGeometry } from 'three'
import type { Furniture } from '../../core/types'
import { isPlantKind } from './furnitureKinds'
import { buildKindGeometry } from './geometry/kinds'
import { plantForm, plantSeed } from './plantShapes'

/** v52: a plant's shape and its seed, or the id its seed is read from, are inputs too */
export type GeometryInput = Pick<Furniture, 'kind' | 'width' | 'depth' | 'height' | 'marks'> & Partial<Pick<Furniture, 'id' | 'shape' | 'seed'>>

/** how many bodies stay memoised: a drag resizes a piece through many sizes, and each is one entry */
const MEMO_LIMIT = 48
const memo = new Map<string, BufferGeometry>()
/**
 * v52: every body still in use anywhere, however many: a garden of more plants than the memo keeps (or one pushed out of
 * it by a long resize) is found again by the walker and by a layer drawn anew, not grown a second time.
 */
const alive = new Map<string, WeakRef<BufferGeometry>>()
const forget = new FinalizationRegistry<string>((key) => {
  if (!alive.get(key)?.deref()) alive.delete(key)
})

/** the memo's key: everything the geometry is made from */
export function geometryKey(piece: GeometryInput): string {
  const { kind, width, depth, height, marks } = piece
  return JSON.stringify([kind, width, depth, height, ...(isPlantKind(kind) ? [plantForm(piece), plantSeed(piece)] : [marks ?? []])])
}

/** v57: the geometry of that key, if it was made and is still there */
export function knownGeometry(key: string): BufferGeometry | undefined {
  const recent = memo.get(key)
  if (recent) {
    memo.delete(key)
    memo.set(key, recent)
    return recent
  }
  // Not put back in the memo: that would push out, and free, another that is in use.
  return alive.get(key)?.deref()
}

/** the piece's geometry, made once per set of inputs (least recently used ones are let go) */
export function furnitureGeometry(piece: GeometryInput): BufferGeometry {
  const key = geometryKey(piece)
  return knownGeometry(key) ?? keepGeometry(key, buildKindGeometry(piece))
}

/** v57: keeps what was made for that key, here or in the plants' worker */
export function keepGeometry(key: string, geometry: BufferGeometry): BufferGeometry {
  alive.set(key, new WeakRef(geometry))
  forget.register(geometry, key)
  memo.set(key, geometry)
  if (memo.size > MEMO_LIMIT) {
    const [oldest, dropped] = memo.entries().next().value!
    memo.delete(oldest)
    // Off the graphics card too (a tree is up to 2 MB, and a resize makes one at every step), unless a mesh draws it still.
    if (!held.has(dropped)) dropped.dispose()
  }
  return geometry
}

/** v57: how many meshes draw a body: one the memo let go was thrown off the graphics card under them, and sent there again */
const held = new Map<BufferGeometry, number>()

/** Keeps a body on the graphics card while a mesh draws it; returns what lets it go. */
export function holdGeometry(geometry: BufferGeometry): () => void {
  held.set(geometry, (held.get(geometry) ?? 0) + 1)
  return () => {
    const left = held.get(geometry)! - 1
    if (left) return void held.set(geometry, left)
    held.delete(geometry)
    if (![...memo.values()].includes(geometry)) geometry.dispose()
  }
}
