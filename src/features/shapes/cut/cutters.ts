// The cut shapes as solids in the house (SPEC v10 Q2, Q17, Q18): what every target is cut by. Pure, and
// cheap to ask again: the list is kept per doc, and each cutter's solid per content, so a commit that leaves
// a cut where it was hands back the very same geometry, which is what the cut cache matches cutters by.
import type { Box3, BufferGeometry } from 'three'
import type { FreeShape, HouseDoc, Id } from '../../../core/types'
import { shapeLocalGeometry, shapePose } from '../geometry'

export interface Cutter {
  /** the cut shape's id */
  id: Id
  /** the shape as it was when its solid was made */
  shape: FreeShape
  /** the shape's solid where it stands, in world space; the same object while that does not change */
  geometry: BufferGeometry
  /** that solid's bounds, in world space */
  box: Box3
}

const perDoc = new WeakMap<HouseDoc, readonly Cutter[]>()
/** the cutter last made for each shape, with the content it was made from */
const perShape = new Map<Id, { content: string; cutter: Cutter }>()

/**
 * The cutter of a cut shape, made anew only when its solid would differ: its kind, sizes, outline, attachment
 * or its pose (which reads its level and, attached, its wall) changed. Every commit clones the doc, so the
 * shape's own identity says nothing.
 */
export function cutterOf(doc: HouseDoc, shape: FreeShape): Cutter {
  const pose = shapePose(doc, shape)
  const content = JSON.stringify([shape.kind, shape.mode, shape.size, shape.outline ?? null, shape.attach ?? null, pose.elements])
  const known = perShape.get(shape.id)
  if (known?.content === content) return known.cutter
  // The one it replaces was never drawn, so it holds nothing on the GPU to dispose.
  const geometry = shapeLocalGeometry(shape).applyMatrix4(pose)
  geometry.computeBoundingBox()
  const cutter: Cutter = { id: shape.id, shape, geometry, box: geometry.boundingBox!.clone() }
  perShape.set(shape.id, { content, cutter })
  return cutter
}

/** Every cut shape of the doc as a cutter, or only those of one level. */
export function cuttersFor(doc: HouseDoc, levelId?: Id): readonly Cutter[] {
  let all = perDoc.get(doc)
  if (!all) {
    const cuts = Object.values(doc.shapes).filter((shape) => shape.mode === 'cut')
    all = cuts.map((shape) => cutterOf(doc, shape))
    perDoc.set(doc, all)
    // Shapes gone from the doc take their solids with them; an undo makes them again.
    const kept = new Set(cuts.map((shape) => shape.id))
    for (const id of perShape.keys()) if (!kept.has(id)) perShape.delete(id)
  }
  return levelId === undefined ? all : all.filter((cutter) => cutter.shape.levelId === levelId)
}

/** The cutters whose bounds meet `box`: the only ones worth cutting a target with. */
export const cuttersTouching = (cutters: readonly Cutter[], box: Box3): Cutter[] => cutters.filter((cutter) => cutter.box.intersectsBox(box))
