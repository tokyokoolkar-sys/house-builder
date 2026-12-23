// v18: where a piece stands, read from the house alone (no three.js). A piece's own frame: x across its width, z from
// its back (-depth/2) to its front (+depth/2), y up from its foot. `rotationDeg` turns +x toward +z, as a group's turn
// does (core/group placePoint); `mirrored` flips its own x.
import { GROUND_LEVEL_ID } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { levelBase, levelHeight } from '../../core/levels'
import { standingBase } from '../../core/standing'
import { pitsOf } from '../floors/groundPits'
import { hangsFromCeiling } from './furnitureKinds'
import type { Furniture, HouseDoc, Vec2 } from '../../core/types'

/** The rotation about the vertical three.js draws a piece with (its rotation.y turns +x toward -z, so negated). */
export const furnitureYaw = (piece: Pick<Furniture, 'rotationDeg'>): number => (-piece.rotationDeg * Math.PI) / 180 + 0

/** A point of the piece's own plan frame, on the plan of the house. */
export function furniturePoint(piece: Pick<Furniture, 'at' | 'rotationDeg'>, local: Vec2): Vec2 {
  const turn = (piece.rotationDeg * Math.PI) / 180
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  return { x: piece.at.x + local.x * c - local.z * s, z: piece.at.z + local.x * s + local.z * c }
}

/** The four corners of the body on the plan, in turn round it. */
export function furnitureCorners(piece: Pick<Furniture, 'at' | 'rotationDeg' | 'width' | 'depth'>): Vec2[] {
  const [w, d] = [piece.width / 2, piece.depth / 2]
  return boxCorners(piece, -w, w, -d, d)
}

const boxCorners = (piece: Pick<Furniture, 'at' | 'rotationDeg'>, x0: number, x1: number, z0: number, z1: number): Vec2[] =>
  [
    { x: x0, z: z0 },
    { x: x1, z: z0 },
    { x: x1, z: z1 },
    { x: x0, z: z1 },
  ].map((p) => furniturePoint(piece, p))

/** v52: the four corners on the plan of one stem of a tree, given in the tree's own frame. */
export function stemCorners(piece: Pick<Furniture, 'at' | 'rotationDeg' | 'mirrored'>, { x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }): Vec2[] {
  return piece.mirrored ? boxCorners(piece, -x1, -x0, z0, z1) : boxCorners(piece, x0, x1, z0, z1)
}

/**
 * The floor surface under a plan point, metres from its level's floor: the highest platform holding it (the helper
 * columns stand by, core/standing `standingBase`), else the sunken floor it lies in (the pits the walker stands in,
 * floors/groundPits `pitsOf`: ground level only), else 0.
 */
export function floorUnder(doc: HouseDoc, levelId: Furniture['levelId'], point: Vec2): number {
  const platform = standingBase(doc, levelId, point)
  if (platform > 0) return platform
  let sunken = 0
  for (const pit of pitsOf(doc)) {
    if (pit.depth < sunken && pointInPolygon(point, pit.outline)) sunken = pit.depth
  }
  // Only ground pits exist (pitsOf); a piece on an upper level is never in one.
  return levelId === GROUND_LEVEL_ID ? sunken : 0
}

/** v26: the longest drop a pendant is drawn with on a level this high: its bottom stays 0.3 m above the floor. */
const PENDANT_FLOOR_CLEARANCE = 0.3
/** v26: the shortest drop drawn, however low the level. */
const PENDANT_DROP_MIN = 0.1

/**
 * v26: a pendant's drop as drawn: its stored height, but no longer than its level allows (the level's height less
 * PENDANT_FLOOR_CLEARANCE), and never under PENDANT_DROP_MIN. The stored height is not changed, so a save loads as it was.
 */
export const pendantDrop = (stored: number, levelHeightM: number): number =>
  Math.max(PENDANT_DROP_MIN, Math.min(stored, levelHeightM - PENDANT_FLOOR_CLEARANCE))

/**
 * v26: the height a piece's body is drawn with (its geometry, its pick box and its light). A pendant is drawn with its
 * pendantDrop; every other piece as stored.
 */
export function drawnHeight(doc: HouseDoc, piece: Pick<Furniture, 'kind' | 'height' | 'levelId'>): number {
  return piece.kind === 'pendant' ? pendantDrop(piece.height, levelHeight(doc, piece.levelId)) : piece.height
}

/**
 * Metres above its level's floor where the body's bottom is (SPEC v18 rule 8): the floor under its centre plus its `base`.
 * v21: a ceiling fixture hangs from its level's ceiling instead (SPEC v21 L2): its top at the level's height, whatever
 * stands under it and whatever its base says, so it follows a change of the level's height. Every reader of a piece's
 * height goes through here.
 */
export function furnitureLift(doc: HouseDoc, piece: Furniture): number {
  if (hangsFromCeiling(piece.kind)) return levelHeight(doc, piece.levelId) - drawnHeight(doc, piece)
  return floorUnder(doc, piece.levelId, piece.at) + (piece.base ?? 0)
}

/** The world height of the body's bottom. */
export const furnitureFoot = (doc: HouseDoc, piece: Furniture): number => levelBase(doc, piece.levelId) + furnitureLift(doc, piece)
