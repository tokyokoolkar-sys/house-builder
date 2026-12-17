// v38 (SPEC v38 rule 18): the boxes the walker meets from a face in a wrap: its stretch's outer boxes, on its own line,
// so round an outside corner they run on to the joint and round an inside one they stop there. Pure: no React.
import { bottomOf } from '../../../core/levels'
import type { HouseDoc, Side, Wall } from '../../../core/types'
import { alongPieces, facadeWalkerBoxes, faceLine, facePoint, type WalkerBox } from '../facadeGeometry'
import { outerBoxes } from '../pattern/outerBoxes'
import { windowed } from '../pattern/windowLayout'
import { wrapDrawOf } from './wrapLayout'

/** A wrapped face's walker boxes, or null when the face is drawn alone (in no wrap, or its run misses it). */
export function wrapWalkerBoxes(doc: HouseDoc, wall: Wall, side: Side): WalkerBox[] | null {
  const wrapped = wrapDrawOf(doc, wall.id, side)
  if (!wrapped) return null
  const { layout, draw } = wrapped
  const { stretch, at } = draw
  const { pattern, gap } = layout.layer
  if (layout.face.height <= 0 || draw.window.x1 <= draw.window.x0) return []
  const bottom = bottomOf(stretch.wall)
  // Wrap metres back to the face's own, then to its centre line's, where facePoint measures.
  const ratio = faceLine(stretch.wall, stretch.side, gap)?.ratio ?? 1
  return outerBoxes(windowed(pattern, layout.face, draw.window), layout.face, draw.drawn.copies, gap).flatMap((box) =>
    alongPieces(stretch.wall, (box.x0 - at) / ratio, (box.x1 - at) / ratio).map(([s0, s1]): WalkerBox => ({
      corners: [facePoint(stretch.wall, stretch.side, s0, 0), facePoint(stretch.wall, stretch.side, s1, 0), facePoint(stretch.wall, stretch.side, s1, box.depth), facePoint(stretch.wall, stretch.side, s0, box.depth)],
      y0: bottom + box.y0,
      y1: bottom + box.y1,
    })),
  )
}

/** The boxes the walker meets from one face's layer: a wrapped face's stretch, or the face's own (facadeWalkerBoxes). */
export const layerWalkerBoxes = (doc: HouseDoc, wall: Wall, side: Side): WalkerBox[] => wrapWalkerBoxes(doc, wall, side) ?? facadeWalkerBoxes(doc, wall, side)
