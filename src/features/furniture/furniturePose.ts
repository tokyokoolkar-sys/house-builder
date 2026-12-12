// v18: where a piece stands, read from the house alone (no three.js). A piece's own frame: x across its width, z from
// its back (-depth/2) to its front (+depth/2), y up from its foot. `rotationDeg` turns +x toward +z, as a group's turn
// does (core/group placePoint); `mirrored` flips its own x.
import { levelBase } from '../../core/levels'
import { standingBase } from '../../core/standing'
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
  return [
    { x: -w, z: -d },
    { x: w, z: -d },
    { x: w, z: d },
    { x: -w, z: d },
  ].map((p) => furniturePoint(piece, p))
}

/**
 * Metres above its level's floor where the body's bottom is (SPEC v18 rule 8): the platform under its centre (the
 * helper columns stand by, core/standing `standingBase`), plus its own `base`.
 */
export const furnitureLift = (doc: HouseDoc, piece: Furniture): number => standingBase(doc, piece.levelId, piece.at) + (piece.base ?? 0)

/** The world height of the body's bottom. */
export const furnitureFoot = (doc: HouseDoc, piece: Furniture): number => levelBase(doc, piece.levelId) + furnitureLift(doc, piece)
