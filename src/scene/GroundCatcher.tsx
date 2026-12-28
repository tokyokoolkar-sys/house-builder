import { useThree, type ThreeEvent } from '@react-three/fiber'
import { useMemo } from 'react'
import { Mesh, Plane, Vector3, type Intersection, type Ray, type Raycaster } from 'three'
import { onLot as onTheLot } from '../core/lot'
import { useHouse } from '../core/store'
import type { Vec2 } from '../core/types'
import { groundSubscribers, pressListeners, type GroundSubscriber } from './groundPointer'

// Much wider than the lot (v19: the largest is 60 m): a ray that crosses y = 3 over the lot can reach the
// ground far outside it, and a drag may be released off the lot.
const CATCHER_SIZE = 400
/** lets the lot edge itself be picked despite rounding */
const EDGE_SLACK = 0.5
/** the distance of a hit that stands for no ground at all: farther than anything drawn */
const SKY = 1e6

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

/** Where each of these hears the event: at its point on the lot, else at one of its own (GroundHandlers.elsewhere). */
const hearing = (event: ThreeEvent<PointerEvent | MouseEvent>, to: GroundSubscriber[]) =>
  to.flatMap((subscriber) => {
    const point = pointAtHeight(event.ray, subscriber.height)
    const at = point && onLot(point) ? point : subscriber.handlers.current.elsewhere?.(event)
    return at ? [{ handlers: subscriber.handlers, at }] : []
  })

function onPointerDown(event: ThreeEvent<PointerEvent>): void {
  if (event.button !== 0 || groundSubscribers.size === 0) return
  const heard = hearing(event, pressListeners())
  if (event.distance === SKY && heard.length === 0) return
  // Keeps move and up coming when a drag leaves the plane or the canvas.
  ;(event.target as Element).setPointerCapture(event.pointerId)
  for (const { handlers, at } of heard) handlers.current.onDown?.(at, event)
}

function onPointerMove(event: ThreeEvent<PointerEvent>): void {
  // Right and middle drags belong to the camera.
  if (event.buttons & ~1) return
  const dragging = event.buttons === 1
  for (const { height, handlers, point: latest } of [...groundSubscribers]) {
    const { elsewhere } = handlers.current
    const point = pointAtHeight(event.ray, height)
    if (!point && !elsewhere) continue
    latest.current = point && (dragging || onLot(point)) ? point : (elsewhere?.(event) ?? null)
    if (latest.current) handlers.current.onMove?.(latest.current, event)
  }
}

function onPointerUp(event: ThreeEvent<PointerEvent>): void {
  // Release now, not on the browser's own schedule: while R3F still holds the
  // capture, the click that follows ignores stopPropagation() on nearer meshes.
  ;(event.target as Element).releasePointerCapture(event.pointerId)
  if (event.button !== 0) return
  dispatch(event.ray, ({ handlers }, point) => handlers.current.onUp?.(point, event), pressListeners())
}

function onClick(event: ThreeEvent<MouseEvent>): void {
  for (const { handlers, at } of hearing(event, pressListeners())) handlers.current.onClick?.(at, event)
}

/** Off the picture nothing is under the pointer. The other tools read that from useUI.pointerWorld, which the sky never sets. */
function onPointerLeave(): void {
  for (const { handlers, point } of groundSubscribers) if (handlers.current.elsewhere) point.current = null
}

/**
 * The plane, and while a tool asks for it (GroundHandlers.elsewhere) also the pointer's own ray that misses it, behind everything
 * else. Any other ray, such as Walk's first click, finds nothing in the sky.
 */
const raycastFor = (pointers: Raycaster) =>
  function (this: Mesh, raycaster: Raycaster, hits: Intersection[]): void {
    const before = hits.length
    Mesh.prototype.raycast.call(this, raycaster, hits)
    if (raycaster !== pointers || hits.length > before || ![...groundSubscribers].some(({ handlers }) => handlers.current.elsewhere)) return
    hits.push({ distance: SKY, point: raycaster.ray.at(SKY, new Vector3()), object: this })
  }

/** The one invisible plane behind every useGroundPointer subscription. */
export function GroundCatcher() {
  const pointers = useThree((s) => s.raycaster)
  const raycast = useMemo(() => raycastFor(pointers), [pointers])
  return (
    <mesh
      rotation-x={-Math.PI / 2}
      raycast={raycast}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
    >
      <planeGeometry args={[CATCHER_SIZE, CATCHER_SIZE]} />
      <meshBasicMaterial visible={false} />
    </mesh>
  )
}
