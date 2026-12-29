// v55 (SPEC v55 rules 37 and 53): keeps the bar beside its thing as the camera moves. In the canvas, so that it goes with the
// frame that is drawn. Every frame only some thirty points are put on screen and the bar is moved by its style; the thing's
// own, for which the scene is walked, are found again only after a change.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Mesh, Vector3, type Camera, type Material, type Object3D } from 'three'
import { unfollowed } from '../follow/group'
import { clickSlop } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { isEditing, useUI } from '../../core/ui'
import { selectionHidden } from '../../core/visibility'
import { groupClip, useGroupDrag } from '../../scene/group/gestures'
import { ringOf } from '../../scene/group/math'
import { meshesOf } from '../../scene/highlight/pickMeshes'
import { barElement, giveOutline, layout, setDocked } from './barLayout'
import { barPlace, type BarSpot, type ScreenRect } from './barPlace'
import { closeStrip, useBar } from './barStore'
import { barThing } from './barThing'
import { thingRecord } from './kinds'
import { outermost } from './outermost'
import { seeSides } from './sides'
import type { ScreenPoint } from './panelPlace'

/** The frames after a change at which the points are found again: meshes and arrows follow the house by a frame or more. */
const LOOKS: readonly number[] = [1, 2, 4, 8]
/** Every arrow is this near the middle of what catches the pointer, in pixels: half of ARROW_PX, its head and its rim. */
const HANDLE_REACH = 28
const RING_POINTS = 16
const RING_REACH = 6

const isHandle = ({ name }: Object3D) => (name.startsWith('arrow:') && name !== 'arrow:level') || name.startsWith('railing-handle:')

/** What the bar keeps clear of, in the world. */
interface Extent {
  /** the thing's outermost points */
  points: Vector3[]
  /** what catches the pointer of each of its arrows */
  handles: Object3D[]
  ring: Vector3[]
}

/** The turning ring, in edit mode. */
function ringPoints(doc: HouseDoc): Vector3[] {
  const ui = useUI.getState()
  const movable = isEditing(ui) ? unfollowed(doc, ui.selected) : []
  const ring = movable.length > 0 ? ringOf(doc, groupClip(doc, movable)) : null
  if (!ring) return []
  return Array.from({ length: RING_POINTS }, (_, i) => {
    const angle = (i / RING_POINTS) * Math.PI * 2
    return new Vector3(ring.centre.x + ring.radius * Math.cos(angle), ring.y, ring.centre.z + ring.radius * Math.sin(angle))
  })
}

function extentOf(scene: Object3D): Extent {
  const { doc } = useHouse.getState()
  const thing = barThing()
  const held = thingRecord(thing?.kind)?.held
  const selected = held ? [] : useUI.getState().selected
  const extent: Extent = { points: outermost(meshesOf(scene, doc, selected)), handles: [], ring: held ? [] : ringPoints(doc) }
  if (held) for (const { x, y, z } of thingRecord(thing!.kind)?.outline?.(doc, thing!.id) ?? []) extent.points.push(new Vector3(x, y, z))
  // What no mesh shows counts too: the outline of an opening.
  for (const one of selected) {
    const outline = thingRecord(one.kind)?.outline
    if (outline && !selectionHidden(one)) for (const { x, y, z } of outline(doc, one.id)) extent.points.push(new Vector3(x, y, z))
  }
  // Where two arrows come too close one is left out for as long as they do. It counts all the same: it can be back any frame.
  scene.traverse((object) => void (isHandle(object) && extent.handles.push(object)))
  return extent
}

type Size = { width: number; height: number; left: number; top: number }

const point = new Vector3()
const at = new Vector3()

/** Puts a point of the world on screen, in `at`, in CSS pixels; false when it is behind the camera. */
function toScreen(from: Vector3, camera: Camera, size: Size): boolean {
  at.copy(from).applyMatrix4(camera.matrixWorldInverse)
  if (at.z > 0) return false
  at.applyMatrix4(camera.projectionMatrix)
  at.set(size.left + ((at.x + 1) / 2) * size.width, size.top + ((1 - at.y) / 2) * size.height, 0)
  return true
}

/** The thing with its arrows on screen; null when it is drawn by nothing or reaches behind the camera. */
function screenRect({ points, handles, ring }: Extent, camera: Camera, size: Size): ScreenRect | null {
  if (points.length === 0) return null
  const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  const grow = (by: number) => {
    rect.left = Math.min(rect.left, at.x - by)
    rect.right = Math.max(rect.right, at.x + by)
    rect.top = Math.min(rect.top, at.y - by)
    rect.bottom = Math.max(rect.bottom, at.y + by)
  }
  for (const far of points) {
    if (!toScreen(far, camera, size)) return null
    grow(0)
  }
  for (const handle of handles) if (toScreen(point.setFromMatrixPosition(handle.matrixWorld), camera, size)) grow(HANDLE_REACH)
  for (const step of ring) if (toScreen(step, camera, size)) grow(RING_REACH)
  return rect
}

/** The same as points, for what must know its shape (panelPlace); the whole view when a part of it is behind the camera. */
function screenPoints({ points, handles, ring }: Extent, camera: Camera, size: Size): ScreenPoint[] {
  const around = ({ x, y }: ScreenPoint, by: number) => [-by, by].flatMap((dx) => [-by, by].map((dy) => ({ x: x + dx, y: y + dy })))
  const middle = { x: size.left + size.width / 2, y: size.top + size.height / 2 }
  if (points.some((far) => !toScreen(far, camera, size))) return around(middle, Math.max(size.width, size.height) / 2)
  const thing = points.map((far) => (toScreen(far, camera, size), { x: at.x, y: at.y }))
  const arrows = handles.flatMap((handle) => (toScreen(point.setFromMatrixPosition(handle.matrixWorld), camera, size) ? around(at, HANDLE_REACH) : []))
  return [...thing, ...arrows, ...ring.flatMap((step) => (toScreen(step, camera, size) ? around(at, RING_REACH) : []))]
}

/** The plane under everything that takes the presses on empty ground (GroundCatcher): unseen, and the scene's own child. */
const isGround = (object: Object3D) => object.parent?.parent === null && object instanceof Mesh && !(object.material as Material).visible

/** Whether something in the scene but the ground holds the pointer: an arrow, a point, or the thing by its body. */
function heldIn(captured: ReadonlyMap<number, ReadonlyMap<Object3D, unknown>>): boolean {
  for (const held of captured.values()) for (const object of held.keys()) if (!isGround(object)) return true
  return false
}

export function BarTracker() {
  const now = useRef({ element: null as HTMLElement | null, extent: null as Extent | null, since: 0, spot: null as BarSpot | null, moved: '', press: null as { x: number; y: number } | null, away: false })

  useEffect(() => {
    const again = () => void (now.current.since = 0)
    const offHouse = useHouse.subscribe((state, before) => state.doc !== before.doc && again())
    const offUI = useUI.subscribe((state, before) => {
      if (state.selected !== before.selected || state.editing !== before.editing || state.cutaway !== before.cutaway || state.activeLevelId !== before.activeLevelId) again()
    })
    return () => {
      offHouse()
      offUI()
    }
  }, [])

  const get = useThree((s) => s.get)
  useEffect(
    () =>
      giveOutline(() => {
        const { camera, size } = get()
        return now.current.extent ? screenPoints(now.current.extent, camera, size) : []
      }),
    [get],
  )

  useFrame(({ scene, camera, size, pointer, internal }) => {
    const own = now.current
    const element = barElement()
    if (element !== own.element) Object.assign(own, { element, extent: null, since: 0, spot: null, moved: '', press: null, away: false })
    const thing = barThing()
    seeSides(useHouse.getState().doc, thing, camera.position)
    if (!element || layout.bar.width === 0 || !thing) return
    own.since += 1
    if (LOOKS.includes(own.since)) own.extent = extentOf(scene)
    // A thing placed this moment is not drawn yet: the bar waits for it rather than show in the wrong place first.
    if (!own.extent || (own.spot === null && own.extent.points.length === 0 && own.since < LOOKS[LOOKS.length - 1])) return

    // Out of sight while an arrow or the thing itself is dragged; a press that has not moved yet may still be a click.
    const held = heldIn(internal.capturedMap)
    if (!held) own.press = null
    else own.press ??= { x: pointer.x, y: pointer.y }
    const travelled = own.press ? Math.hypot(((pointer.x - own.press.x) * size.width) / 2, ((pointer.y - own.press.y) * size.height) / 2) : 0
    const away = travelled > clickSlop() || (own.away && held) || useGroupDrag.getState().drag !== null
    if (away !== own.away) {
      own.away = away
      element.toggleAttribute('data-away', away)
      // A thing dragged is a thing touched (rule 40); a finger's press alone does not close the strip, for it may turn the view.
      if (away && useBar.getState().strip) closeStrip()
    }
    if (away) return

    const place = barPlace({ ...layout, target: screenRect(own.extent, camera, size), last: own.spot })
    const moved = `translate3d(${place.x}px, ${place.y}px, 0)`
    if (moved !== own.moved) element.style.transform = own.moved = moved
    if (place.spot !== own.spot) {
      own.spot = place.spot
      element.dataset.spot = place.spot
      setDocked(place.spot === 'docked')
    }
  })
  return null
}
