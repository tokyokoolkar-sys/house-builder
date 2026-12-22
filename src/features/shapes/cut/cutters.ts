// The cut shapes as solids in the house (SPEC v10 Q2, Q17, Q18): what every target is cut by. Pure, and
// cheap to ask again: the list is kept per doc, and each cutter's solid per content, so a commit that leaves
// a cut where it was hands back the very same geometry, which is what the cut cache matches cutters by.
import { BufferAttribute, Vector3, type Box3, type BufferGeometry } from 'three'
import type { FreeShape, HouseDoc, Id } from '../../../core/types'
import { isLaid } from '../flat'
import { FLAT_CUT_OVERSHOOT, shapeLocalGeometry, shapePose, solidOf, UNROLLED } from '../geometry'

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
 * v50: a bent cutter with the texture of the faces it opens: metres along the curve and up from the house's ground, which
 * the house's own axes (csg.ts) would stretch round it.
 */
function laidRound(solid: BufferGeometry, base: number): BufferGeometry {
  const laid = solid.toNonIndexed()
  const flat = laid.getAttribute(UNROLLED)
  const uv = new Float32Array(flat.count * 2)
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  for (let i = 0; i + 2 < flat.count; i += 3) {
    a.fromBufferAttribute(flat, i)
    const normal = b.fromBufferAttribute(flat, i + 1).sub(a).cross(c.fromBufferAttribute(flat, i + 2).sub(a))
    const [across, up, out] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    for (let k = i; k < i + 3; k++) {
      const [x, y, z] = [flat.getX(k), flat.getY(k) + base, flat.getZ(k)]
      uv.set(up >= across && up >= out ? [x, z] : across >= out ? [z, y] : [x, y], k * 2)
    }
  }
  laid.setAttribute('uv', new BufferAttribute(uv, 2))
  laid.deleteAttribute(UNROLLED)
  // Kept by the cut (csg.ts).
  laid.userData.laid = true
  return laid
}

/**
 * The cutter of a cut shape, made anew only when its solid would differ: what that is built from, what it is in
 * or its pose (which reads its level and, attached, its wall) changed. Every commit clones the doc, so the
 * shape's own identity says nothing.
 */
export function cutterOf(doc: HouseDoc, shape: FreeShape): Cutter {
  const pose = shapePose(doc, shape)
  const content = JSON.stringify([solidOf(shape), shape.attach ?? null, shape.host ?? null, shape.through ?? null, pose.elements])
  const known = perShape.get(shape.id)
  if (known?.content === content) return known.cutter
  // The one it replaces was never drawn, so it holds nothing on the GPU to dispose.
  const solid = shapeLocalGeometry(shape, isLaid(shape) ? FLAT_CUT_OVERSHOOT : undefined)
  const geometry = (solid.hasAttribute(UNROLLED) ? laidRound(solid, pose.elements[13]) : solid).applyMatrix4(pose)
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

/** How close (m) to a level's floor a cutter's end counts as at it, when a slab is cut (SPEC v14 rule 17). */
export const FLOOR_SKIN = 0.002

/** each cutter's solid stretched up to a height, by the height, so a stretched cutter is the same object while its solid is */
const raised = new WeakMap<BufferGeometry, Map<number, Cutter>>()

/** The cutter with every corner at or above `from` lifted to `to`: its top stretched up, the rest as it is. */
function raisedCutter(cutter: Cutter, from: number, to: number): Cutter {
  const known = raised.get(cutter.geometry) ?? new Map<number, Cutter>()
  raised.set(cutter.geometry, known)
  const key = Math.round(from * 1e6) * 1e6 + Math.round(to * 1e6)
  const found = known.get(key)
  if (found) return found
  const geometry = cutter.geometry.clone()
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) if (position.getY(i) >= from) position.setY(i, to)
  position.needsUpdate = true
  geometry.computeBoundingBox()
  const made: Cutter = { ...cutter, geometry, box: geometry.boundingBox!.clone() }
  known.set(key, made)
  return made
}

/**
 * The cutters a slab is cut by, reading its top as the level's floor `floor` (its top stands a hair over it,
 * `top`, world heights): one standing on the floor (its bottom at or above it, less FLOOR_SKIN) does not reach
 * the slab under it, so a doorway leaves no notch; one ending at the floor (its top within FLOOR_SKIN of it, or
 * between it and the slab's top) goes through to the top, leaving no skin. Others as they are.
 */
export function slabCutters(cutters: readonly Cutter[], floor: number, top: number): Cutter[] {
  return cutters.flatMap((cutter) => {
    const { min, max } = cutter.box
    if (min.y >= floor - FLOOR_SKIN) return []
    if (max.y >= floor - FLOOR_SKIN && max.y <= top + FLOOR_SKIN) return [raisedCutter(cutter, floor - FLOOR_SKIN, top + 0.01)]
    return [cutter]
  })
}

/** The cutters whose bounds meet `box`: the only ones worth cutting a target with. */
export const cuttersTouching = (cutters: readonly Cutter[], box: Box3): Cutter[] => cutters.filter((cutter) => cutter.box.intersectsBox(box))
