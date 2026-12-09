// What each kind of target needs to be cut (SPEC v10 Q10, Q17, Q22): the side of a wall a cut enters from,
// the prisms of a wall a cut reaches, floors and platforms as solids, a solid shape's key.
import { useEffect, useMemo } from 'react'
import { Box3, Matrix4, Vector3, type BufferGeometry } from 'three'
import type { FreeShape, Side, Vec2, Wall } from '../../../core/types'
import { closestAlong, leftNormalAt, pointAt } from '../../walls/arc'
import type { Prism } from '../../walls/footprint'
import { cuttersTouching, type Cutter } from './cutters'
import { outlineSolid } from './solids'
import { useCutGeometry, useCuttersTouching } from './useCut'

/** a cutter's centre this close to a wall's centre line is on neither side */
const ON_LINE = 1e-6

/**
 * The side of the wall a cut enters from, whose finish the faces it opens take (SPEC v10 Q10). A prism knifed
 * into this wall entered from the face it was drawn on; any other cut from the face its centre is nearer, the
 * left one when it is centred in the wall.
 */
export function wallSideOf(wall: Wall, cutter: Cutter): Side {
  const { kind, attach } = cutter.shape
  if (kind === 'prism' && attach?.wallId === wall.id) return attach.side
  const centre = cutter.box.getCenter(new Vector3())
  const along = closestAlong(wall, centre)
  const on = pointAt(wall, along)
  const left = leftNormalAt(wall, along)
  return (centre.x - on.x) * left.x + (centre.z - on.z) * left.z < -ON_LINE ? 'right' : 'left'
}

function prismBox({ corners, bottom, top }: Prism, y: number): Box3 {
  const box = new Box3()
  for (const { x, z } of corners) box.expandByPoint(new Vector3(x, y + bottom, z)).expandByPoint(new Vector3(x, y + top, z))
  return box
}

/**
 * The prisms of a wall body drawn at height `y` that a cut shape's bounds meet: each is carved as a closed solid
 * of its own, since the prisms together leave their seams out and are no one solid. None when `y` is left out
 * (a preview, which is never cut).
 */
export function useCutPrisms(prisms: readonly Prism[], y: number | undefined): ReadonlySet<Prism> {
  const boxes = useMemo(() => (y === undefined ? null : prisms.map((prism) => prismBox(prism, y))), [prisms, y])
  const all = useMemo(() => boxes && boxes.reduce((union, box) => union.union(box), new Box3()), [boxes])
  const cutters = useCuttersTouching(all)
  return useMemo(() => new Set(boxes ? prisms.filter((_, i) => cuttersTouching(cutters, boxes[i]).length > 0) : []), [prisms, boxes, cutters])
}

/** the groups of a floor's solid: its top (whose finish a cut's faces take), and for a platform its sides */
const TOP = 0
const PLATFORM_SIDES = 1
const PLATFORM_UNDERSIDE = 2
const SHEET_REST = 1

/** The outline's solid, made again only when its coordinates change. */
function useOutlineSolid(nodes: readonly Vec2[], top: number, sidesGroup: number, bottomGroup: number): { solid: BufferGeometry; outline: string } {
  const outline = JSON.stringify(nodes)
  const solid = useMemo(() => outlineSolid(JSON.parse(outline), top, sidesGroup, bottomGroup), [outline, top, sidesGroup, bottomGroup])
  useEffect(() => () => solid.dispose(), [solid])
  return { solid, outline }
}

/**
 * A flat floor's sheet at `top` above its level's floor (which stands at `y`), carved where cut shapes overlap
 * it (SPEC v10 Q17, Q22): its solid reaches down to the level's floor, and only its top and the faces a cut
 * opens are drawn, in the top's finish. The sheet itself while nothing cuts it.
 */
export function useCutSheet(key: string, nodes: readonly Vec2[], top: number, sheet: BufferGeometry, y: number): BufferGeometry {
  const { solid, outline } = useOutlineSolid(nodes, top, SHEET_REST, SHEET_REST)
  const world = new Matrix4().makeTranslation(0, y, 0)
  return useCutGeometry(`${key}:${outline}:${top}`, solid, world, { faceGroup: () => TOP, hiddenGroup: SHEET_REST, uncut: sheet })
}

/**
 * A platform with what cut shapes take out of it: one geometry, the top in group 0 and the sides in group 1,
 * the faces a cut opens in the top's finish. Null while nothing cuts it, and it is drawn as before.
 */
export function useCutPlatform(key: string, nodes: readonly Vec2[], top: number, y: number): BufferGeometry | null {
  const { solid, outline } = useOutlineSolid(nodes, top, PLATFORM_SIDES, PLATFORM_UNDERSIDE)
  const world = new Matrix4().makeTranslation(0, y, 0)
  const shown = useCutGeometry(`${key}:${outline}:${top}`, solid, world, { faceGroup: () => TOP, hiddenGroup: PLATFORM_UNDERSIDE })
  return shown === solid ? null : shown
}

/** What a shape's drawn solid is made from, for the cut cache; null for a cut, which nothing cuts (SPEC v10 Q17). */
export const shapeCutKey = (shape: FreeShape): string | null =>
  shape.mode === 'solid' ? `shape:${shape.id}:${JSON.stringify([shape.kind, shape.size, shape.outline ?? null])}` : null
