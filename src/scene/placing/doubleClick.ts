// What a double-click in edit mode adds a point to (SPEC v8 Q19, v9 Q7).
import type { Object3D, Raycaster } from 'three'
import { pickOf } from '../../core/pick'
import { levelBase, levelRelation, levelTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection, ShapeKind } from '../../core/types'
import { isEditing, useUI } from '../../core/ui'
import { addShapePoint, addWallPoint } from './addPoint'
import { planPoint } from './ray'

/** How things stood before the first of the two clicks. */
export interface FirstPress {
  selection: Selection | null
  doc: HouseDoc
  placing: boolean
}

/** The height of the plane a shape's outline is drawn on. */
function shapeHeight(doc: HouseDoc, kind: ShapeKind, id: string): number {
  if (kind === 'roof') return levelTop(doc, doc.roofs[id].levelId) + doc.roofs[id].baseOffset
  if (kind === 'floor') return levelBase(doc, doc.floors[id].levelId) + doc.floors[id].height
  return levelBase(doc, doc.voids[id].levelId)
}

const isShown = (object: Object3D | null): boolean => !object || (object.visible && isShown(object.parent))

export function doubleClick({ selection, doc: before, placing }: FirstPress, raycaster: Raycaster, scene: Object3D): void {
  const { doc } = useHouse.getState()
  const ui = useUI.getState()
  // Points are edit mode's: outside it a double-click adds none.
  // The clicks already did something (placed a group, turned a stair, straightened an edge).
  // Nor is a double-click on a node handle one on its edge.
  if (!isEditing(ui) || placing || doc !== before || ui.hoveredNode) return

  const hits = raycaster
    .intersectObjects(scene.children, true)
    .filter((hit) => isShown(hit.object))
    .flatMap(({ object, point }) => {
      const tag = pickOf(object)
      return tag ? [{ tag, at: { x: point.x, z: point.z } }] : []
    })

  if (selection && (selection.kind === 'floor' || selection.kind === 'roof' || selection.kind === 'void')) {
    const { kind, id } = selection
    const shape = doc[`${kind}s`][id]
    if (shape && levelRelation(doc, shape.levelId, ui.activeLevelId) !== 'above') {
      // Where the ray met the shape itself, else where it crosses the outline's plane.
      const own = hits.find(({ tag }) => 'selection' in tag && tag.selection.id === id)?.at
      const level = planPoint(raycaster, shapeHeight(doc, kind, id))
      if ([own, level].some((p) => p && addShapePoint(kind, id, p))) {
        // A click just off the shape had deselected it.
        ui.setSelection(selection)
        return
      }
    }
  }

  // v55 (SPEC v55 rule 46): the clicks were on a railing they only just missed, not on the wall behind it.
  if (ui.selection && ['railing', 'stair', 'void'].includes(ui.selection.kind)) return
  const [nearest] = hits
  if (!nearest || !('selection' in nearest.tag)) return
  const { kind, id } = nearest.tag.selection
  // An opening stands in its wall: a point there is refused as inside it.
  if (kind === 'wall') addWallPoint(id, nearest.at)
  else if (kind === 'opening' && doc.openings[id]) addWallPoint(doc.openings[id].wallId, nearest.at)
}
