// v55 (SPEC v55 rule 46): a railing's bars are a pixel or two wide from where one looks at a house, so a click that just misses
// them is on the railing all the same, unless it hits something small. A click, what is hovered and a Shift-click all ask here.
import { Mesh, Raycaster, Vector2, type Camera, type Intersection, type Object3D } from 'three'
import { selectableIn } from '../../core/lockFlags'
import { pickOf } from '../../core/pick'
import { isTouch } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { isHandle } from '../../scene/isHandle'
import { mayBeNear, nearEdges, type Near } from './nearEdges'
import { railingAround, railingsDrawn } from './nearby'

/** a click this near a railing's drawn parts, in pixels, is on it; a finger is less exact */
const NEAR_PX = 6
const NEAR_TOUCH_PX = 14
/** what lies behind most of a picture: a click on it may be meant for a railing in front */
const LARGE: readonly string[] = ['wall', 'floor', 'roof', 'void']
/** something this much nearer than a railing's part hides it; a post stands a little in the floor */
const HIDES = 0.06
/** so many of the nearest parts are looked at for one that is not hidden */
const LOOKED_AT = 5

export interface Aim {
  scene: Object3D
  camera: Camera
  /** the canvas, in pixels, and the point on it */
  width: number
  height: number
  x: number
  y: number
}

const shown = (object: Object3D | null): boolean => !object || (object.visible && shown(object.parent))
const drawnMaterial = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.visible === true

/** Whether something hit straight on keeps the click: all but a wall, a floor, a ceiling, a roof, an opening's hole and the ground. */
function keepsClick(object: Object3D): boolean {
  if (railingAround(object)) return true
  const tag = pickOf(object)
  return tag !== null && 'selection' in tag && !LARGE.includes(tag.selection.kind)
}

/** A railing that a click can select: never a locked one, whose wall behind is what the click is for (SPEC v14 rule 2). */
function selectable(railing: Object3D): boolean {
  const tag = pickOf(railing)
  return tag !== null && 'selection' in tag && selectableIn(useHouse.getState().doc, tag.selection)
}

const caster = new Raycaster()
const spot = new Vector2()

/** Whether the near part of a railing can be seen: nothing drawn stands before it. */
function seen({ point }: Near, { scene, camera }: Aim): number | null {
  const there = point.clone().project(camera)
  caster.setFromCamera(spot.set(there.x, there.y), camera)
  const away = caster.ray.origin.distanceTo(point)
  const before = caster.intersectObject(scene, true).find((hit) => hit.object instanceof Mesh && shown(hit.object) && drawnMaterial(hit.object) && !isHandle(hit) && !railingAround(hit.object))
  return before && before.distance < away - HIDES ? null : away
}

/**
 * The railing a click here is meant for though it hits none, as if it had been hit; null where it hits something that keeps
 * it, or no railing is near. `hits`: what the pointer's ray meets, the nearest first.
 */
export function nearMiss(hits: readonly Intersection[], aim: Aim): Intersection | null {
  const { tool, viewing } = useUI.getState()
  if (tool !== 'select' || viewing) return null
  if (hits.some(isHandle)) return null
  const first = hits.find(({ object }) => shown(object) && pickOf(object))
  if (first && keepsClick(first.object)) return null

  const reach = isTouch() ? NEAR_TOUCH_PX : NEAR_PX
  const found: { object: Object3D; near: Near }[] = []
  for (const [object, { box, edges }] of railingsDrawn()) {
    if (!shown(object) || !selectable(object) || !mayBeNear(box(), object.matrixWorld, aim, reach)) continue
    for (const near of nearEdges(edges(), object.matrixWorld, aim, reach)) found.push({ object, near })
  }
  found.sort((p, q) => p.near.pixels - q.near.pixels)
  for (const { object, near } of found.slice(0, LOOKED_AT)) {
    const distance = seen(near, aim)
    if (distance !== null) return { object, distance, point: near.point }
  }
  return null
}

/**
 * What a press or a click here meets, a railing that it is on or just misses first. Then nothing unseen is met: a window of a wall
 * that is cut away is not drawn but would still be hit, and what is hovered there is the railing (pickMeshes).
 */
export function withRailing(hits: Intersection[], aim: Aim): Intersection[] {
  const visible = hits.filter(({ object }) => shown(object))
  const near = nearMiss(visible, aim)
  if (near) return [near, ...visible]
  return useUI.getState().tool === 'select' && visible.length > 0 && railingAround(visible[0].object) ? visible : hits
}
