import type { ThreeEvent } from '@react-three/fiber'
import { Plane, Vector3, type Ray } from 'three'
import { onLot as onTheLot } from '../core/lot'
import { useHouse } from '../core/store'
import type { Vec2 } from '../core/types'
import { groundSubscribers, pressListeners, type GroundSubscriber } from './groundPointer'

// Much wider than the lot (v19: the largest is 60 m): a ray that crosses y = 3 over the lot can reach the
// ground far outside it, and a drag may be released off the lot.
const CATCHER_SIZE = 400
/** lets the lot edge itself be picked despite rounding */
const EDGE_SLACK = 0.5

const plane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

function pointAtHeight(ray: Ray, height: number): Vec2 | null {
  plane.constant = -height
  return ray.intersectPlane(plane, hit) ? { x: hit.x, z: hit.z } : null
}

// Read at the event: the lot is the doc's (v19).
const onLot = (p: Vec2) => onTheLot(useHouse.getState().doc, p, EDGE_SLACK)

function dispatch(ray: Ray, visit: (subscriber: GroundSubscriber, point: Vec2) => void, to = [...groundSubscribers]): void {
  for (const subscriber of to) {
    const point = pointAtHeight(ray, subscriber.height)
    if (point) visit(subscriber, point)
  }
}

function onPointerDown(event: ThreeEvent<PointerEvent>): void {
  if (event.button !== 0 || groundSubscribers.size === 0) return
  // Keeps move and up coming when a drag leaves the plane or the canvas.
  ;(event.target as Element).setPointerCapture(event.pointerId)
  dispatch(event.ray, ({ handlers }, point) => {
    if (onLot(point)) handlers.current.onDown?.(point, event)
  }, pressListeners())
}

function onPointerMove(event: ThreeEvent<PointerEvent>): void {
  // Right and middle drags belong to the camera.
  if (event.buttons & ~1) return
  const dragging = event.buttons === 1
  dispatch(event.ray, ({ handlers, point: latest }, point) => {
    latest.current = dragging || onLot(point) ? point : null
    if (latest.current) handlers.current.onMove?.(point, event)
  })
}

function onPointerUp(event: ThreeEvent<PointerEvent>): void {
  // Release now, not on the browser's own schedule: while R3F still holds the
  // capture, the click that follows ignores stopPropagation() on nearer meshes.
  ;(event.target as Element).releasePointerCapture(event.pointerId)
  if (event.button !== 0) return
  dispatch(event.ray, ({ handlers }, point) => handlers.current.onUp?.(point, event), pressListeners())
}

function onClick(event: ThreeEvent<MouseEvent>): void {
  dispatch(event.ray, ({ handlers }, point) => {
    if (onLot(point)) handlers.current.onClick?.(point, event)
  }, pressListeners())
}

/** The one invisible plane behind every useGroundPointer subscription. */
export function GroundCatcher() {
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={onClick}
    >
      <planeGeometry args={[CATCHER_SIZE, CATCHER_SIZE]} />
      <meshBasicMaterial visible={false} />
    </mesh>
  )
}
