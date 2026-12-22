// What each kind of target needs to be cut (SPEC v10 Q10, Q17, Q22): the side of a wall a cut enters from,
// the prisms of a wall a cut reaches, floors and platforms as solids, a solid shape's key.
import { useEffect, useMemo } from 'react'
import { Box3, BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import type { FreeShape, Side, Vec2, Wall } from '../../../core/types'
import { closestAlong, leftNormalAt, pointAt } from '../../walls/arc'
import type { Prism } from '../../walls/footprint'
import { solidOf } from '../geometry'
import { cuttersTouching, type Cutter } from './cutters'
import { slabTriangles } from '../../floors/slab'
import { joinGeometries, outlineSolid } from './solids'
import { useCutGeometry, useCuttersTouching } from './useCut'
import { NO_RUNS, type UprightRuns } from '../../finishes/levelRuns'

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
function useOutlineSolid(nodes: readonly Vec2[], top: number, sidesGroup: number, bottomGroup: number, lift = 0, runs: UprightRuns = NO_RUNS): { solid: BufferGeometry; outline: string } {
  const outline = JSON.stringify(nodes)
  const solid = useMemo(() => outlineSolid(JSON.parse(outline), top, sidesGroup, bottomGroup, { lift, runs: runs.runs }), [outline, top, sidesGroup, bottomGroup, lift, runs])
  useEffect(() => () => solid.dispose(), [solid])
  return { solid, outline }
}

/**
 * A floor with holes (a room's floor round the pits of sunken floors) from y = 0 to `top`, closed: its top in
 * group 0, its sides, the holes' sides and its underside in group 1. Coordinates in metres on x and z, as a floor's.
 */
export function holedSheetSolid(nodes: readonly Vec2[], holes: readonly Vec2[][], top: number): BufferGeometry {
  const { positions, uvs, groups } = slabTriangles(nodes, holes, 0, top)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  groups.forEach(({ start, count }, materialIndex) => geometry.addGroup(start, count, materialIndex))
  return geometry
}

/** The sheet's solid: its outline alone, or with its holes cut out when it has any. */
function useSheetSolid(nodes: readonly Vec2[], holes: readonly Vec2[][], top: number): { solid: BufferGeometry; outline: string } {
  const plain = useOutlineSolid(nodes, top, SHEET_REST, SHEET_REST)
  const holed = holes.length ? JSON.stringify(holes) : null
  const solid = useMemo(() => (holed === null ? null : holedSheetSolid(JSON.parse(plain.outline), JSON.parse(holed), top)), [plain.outline, holed, top])
  useEffect(() => () => solid?.dispose(), [solid])
  return solid ? { solid, outline: `${plain.outline}-${holed}` } : plain
}

/**
 * A flat floor's sheet at `top` above its level's floor (which stands at `y`), carved where cut shapes overlap
 * it (SPEC v10 Q17, Q22): its solid reaches down to the level's floor, and only its top and the faces a cut
 * opens are drawn, in the top's finish. The sheet itself while nothing cuts it. `holes` are holes the sheet
 * has of its own (a room floor's pits, v13), which its solid keeps open too.
 */
export function useCutSheet(key: string, nodes: readonly Vec2[], top: number, sheet: BufferGeometry, y: number, holes: readonly Vec2[][] = NO_HOLES): BufferGeometry {
  const { solid, outline } = useSheetSolid(nodes, holes, top)
  const world = new Matrix4().makeTranslation(0, y, 0)
  return useCutGeometry(`${key}:${outline}:${top}`, solid, world, { faceGroup: () => TOP, hiddenGroup: SHEET_REST, uncut: sheet })
}

/**
 * A platform with what cut shapes take out of it: one geometry, the top in group 0 and the sides in group 1,
 * the faces a cut opens in the top's finish. Null while nothing cuts it, and it is drawn as before.
 */
export function useCutPlatform(key: string, nodes: readonly Vec2[], top: number, y: number, runs: UprightRuns = NO_RUNS): BufferGeometry | null {
  const { solid, outline } = useOutlineSolid(nodes, top, PLATFORM_SIDES, PLATFORM_UNDERSIDE, y, runs)
  const world = new Matrix4().makeTranslation(0, y, 0)
  const shown = useCutGeometry(`${key}:${outline}:${top}:${runs.key}`, solid, world, { faceGroup: () => TOP, hiddenGroup: PLATFORM_UNDERSIDE })
  return shown === solid ? null : shown
}

const NO_HOLES: readonly Vec2[][] = []

/** One piece of a target cut on its own (a gable's slope or end): its closed solid, and how it is cut. */
export interface CutPiece {
  /** its content, as useCutGeometry's key */
  key: string
  solid: BufferGeometry
  faceGroup: number
  hiddenGroup?: number
  /** what it draws uncut, when that is not the solid */
  uncut?: BufferGeometry
}

/** the most pieces a target is cut in */
export const MAX_PIECES = 4
const NO_PIECE = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(0), 3))

/** One piece cut, or as it is drawn uncut; nothing for no piece. */
function usePiece(piece: CutPiece | null, world: Matrix4): { shown: BufferGeometry; cut: boolean } {
  const drawn = piece ? (piece.uncut ?? piece.solid) : NO_PIECE
  const faceGroup = piece?.faceGroup ?? 0
  const shown = useCutGeometry(piece?.key ?? null, piece?.solid ?? NO_PIECE, world, { faceGroup: () => faceGroup, hiddenGroup: piece?.hiddenGroup, uncut: drawn })
  return { shown, cut: shown !== drawn }
}

/**
 * A target made of closed solids that may overlap (a gable's two slopes meet in the ridge), each cut on its own,
 * since manifold reads overlapping solids in one mesh wrongly: `whole` while nothing cuts any piece, else every
 * piece as it is drawn, joined in one geometry. Up to MAX_PIECES; missing pieces are none.
 */
export function useCutPieces(whole: BufferGeometry, pieces: readonly (CutPiece | null)[], world: Matrix4): BufferGeometry {
  // Always the same number of pieces, so the hooks run the same way whatever the target's style.
  const a = usePiece(pieces[0] ?? null, world)
  const b = usePiece(pieces[1] ?? null, world)
  const c = usePiece(pieces[2] ?? null, world)
  const d = usePiece(pieces[3] ?? null, world)
  const cut = a.cut || b.cut || c.cut || d.cut
  const joined = useMemo(
    () => (cut ? joinGeometries([a.shown, b.shown, c.shown, d.shown].filter((geometry) => geometry !== NO_PIECE)) : null),
    [cut, a.shown, b.shown, c.shown, d.shown],
  )
  useEffect(() => () => joined?.dispose(), [joined])
  return joined ?? whole
}

/** What a shape's drawn solid is made from, for the cut cache; null for a cut, which nothing cuts (SPEC v10 Q17). */
export const shapeCutKey = (shape: FreeShape): string | null =>
  shape.mode === 'solid' ? `shape:${shape.id}:${JSON.stringify(solidOf(shape))}` : null
