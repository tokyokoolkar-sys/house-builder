// v57 (SPEC v57 rules 16 and 26): the size of a piece or a plant pulled at one of its sides. The side that is pulled moves and the
// one across stays; what grows round a stem or stands on one foot in the middle grows about it. No three.js here.
import { create } from 'zustand'
import { editEach, type Item } from '../../core/editEach'
import { levelHeight } from '../../core/levels'
import { clampToLot } from '../../core/lot'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { Furniture, HouseDoc, Id } from '../../core/types'
import { tidySize } from './furnitureEdit'
import { sizeEditable, sizeLimits, type FurnitureSize } from './furnitureKinds'
import { drawnHeight, furniturePoint, pendantDrop } from './furniturePose'

/** Its sides as one sees them who stands before its front, mirrored or not; its back is where its wall is, and is not pulled. */
export type PulledSide = 'left' | 'right' | 'front' | 'height'
const SIZE_OF: Record<PulledSide, FurnitureSize> = { left: 'width', right: 'width', front: 'depth', height: 'height' }
/** the way each goes in the piece's own plan frame */
export const WAY: Record<Exclude<PulledSide, 'height'>, { x: number; z: number }> = { left: { x: -1, z: 0 }, right: { x: 1, z: 0 }, front: { x: 0, z: 1 } }

const ABOUT_ITS_MIDDLE: ReadonlySet<string> = new Set(['tree', 'small-tree', 'shrub', 'dining-table-round'])
/** Grows to both sides at once, by twice the pull. */
export const growsAboutMiddle = (kind: string): boolean => ABOUT_ITS_MIDDLE.has(kind)

export const sizeAt = (side: PulledSide): FurnitureSize => SIZE_OF[side]

/** v26: a pendant hangs no lower than its storey lets it, whatever is stored: what is pulled is what is drawn. */
export const sizeNow = (doc: HouseDoc, piece: Furniture, size: FurnitureSize): number => (size === 'height' ? tidySize(drawnHeight(doc, piece)) : piece[size])

/** The smallest and the largest a pull gives it: its kind's, and of a pendant no more than its storey shows. */
export function pullLimits(doc: HouseDoc, { kind, levelId }: Furniture, size: FurnitureSize): [number, number] {
  const [min, max] = sizeLimits(kind, size)
  return [min, kind === 'pendant' && size === 'height' ? Math.max(min, Math.min(max, tidySize(pendantDrop(Infinity, levelHeight(doc, levelId))))) : max]
}

/** The piece with this size, held to its kind's limits, pulled there at that side. */
export function pulledPiece(piece: Furniture, side: PulledSide, value: number): Furniture {
  const size = SIZE_OF[side]
  const [min, max] = sizeLimits(piece.kind, size)
  const next = tidySize(Math.min(max, Math.max(min, value)))
  if (next === piece[size]) return piece
  const by = next - piece[size]
  const pulled = { ...piece, [size]: next }
  if (side === 'height') return pulled
  const way = WAY[side]
  if (!growsAboutMiddle(piece.kind)) pulled.at = furniturePoint(piece, { x: (way.x * by) / 2, z: (way.z * by) / 2 })
  if (size === 'width' && piece.marks) {
    // A run's sink and hob are counted along it from its left end, a mirrored one's from its right. Where that end is the one that is
    // pulled they are as much farther from it: they stay where they stand in the room, but for one the run no longer reaches.
    const counted = side === (piece.mirrored ? 'right' : 'left')
    pulled.marks = piece.marks.map((mark) => ({ ...mark, at: tidySize(Math.min(next, Math.max(0, mark.at + (counted ? by : 0)))) }))
  }
  return pulled
}

/** As a drag of the piece: its middle stays on the lot. One that stands where it stood is not asked. */
const leavesLot = (doc: HouseDoc, before: Furniture, { at }: Furniture): boolean => {
  if (at.x === before.at.x && at.z === before.at.z) return false
  const held = clampToLot(doc, at)
  return held.x !== at.x || held.z !== at.z
}

/** How much smaller and how much larger all of these can be made at once, from what they are now. */
export function roomToSize(doc: HouseDoc, pieces: readonly Furniture[], size: FurnitureSize): { less: number; more: number } {
  const room = pieces.map((piece) => {
    const [min, max] = pullLimits(doc, piece, size)
    const now = sizeNow(doc, piece, size)
    return { less: Math.min(0, min - now), more: Math.max(0, max - now) }
  })
  return { less: tidySize(Math.max(...room.map(({ less }) => less))), more: tidySize(Math.min(...room.map(({ more }) => more))) }
}

/** The pieces as a pull draws them, until it is let go. */
export const useFurnitureSizing = create<{ sized: Readonly<Record<Id, Furniture>> | null }>()(() => ({ sized: null }))

/** Draws each as much larger, at the same side of its own; or says why it cannot be, and leaves all as they were drawn. */
export function sizePieces(pieces: readonly Furniture[], side: PulledSide, by: number): string | undefined {
  const { doc } = useHouse.getState()
  // Back where it began each is as it is stored.
  const sized = pieces.map((piece) => (tidySize(by) === 0 ? piece : pulledPiece(piece, side, sizeNow(doc, piece, SIZE_OF[side]) + by)))
  if (sized.some((piece, i) => leavesLot(doc, pieces[i], piece))) return OFF_LOT
  useFurnitureSizing.setState({ sized: Object.fromEntries(sized.map((piece) => [piece.id, piece])) })
}

/** The pull is over: one step to undo, or nothing. */
export function endSizing(keep: boolean): void {
  const { sized } = useFurnitureSizing.getState()
  if (!sized) return
  if (keep) editEach('Resize furniture', 'furniture', Object.keys(sized), ({ id }) => structuredClone(sized[id]) as Item<'furniture'>)
  useFurnitureSizing.setState({ sized: null })
}

/** One size given to each, as if it had been pulled there; those that cannot take it stay as they are. */
export function typeSize(ids: readonly Id[], side: PulledSide, value: number): void {
  const size = SIZE_OF[side]
  editEach('Resize furniture', 'furniture', ids, (piece, doc) => {
    const [min, max] = sizeLimits(piece.kind, size)
    if (!sizeEditable(piece.kind, size) || value < min || value > max) return 'that size is not for them'
    const next = pulledPiece(piece, side, value)
    return leavesLot(doc, piece, next) ? OFF_LOT : next
  })
}
