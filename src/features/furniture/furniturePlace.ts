// v18: where a piece placed or dragged to `point` lands (SPEC v18 rule 7). Track P owns this file and adds the wall
// and corner snaps; phase A hands the point and turn back as they are. Both the tool and the drag call it.
import type { FurnitureKind, HouseDoc, Id, Vec2 } from '../../core/types'

export interface Placed {
  at: Vec2
  rotationDeg: number
}

export function snapPlacement(_doc: HouseDoc, _levelId: Id, _kind: FurnitureKind, point: Vec2, rotationDeg: number): Placed {
  return { at: point, rotationDeg }
}
