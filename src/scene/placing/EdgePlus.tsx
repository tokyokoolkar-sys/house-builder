// v46 (SPEC v46 rule 15): in edit mode, a small + that follows the pointer along the selected floor's or roof's drawn
// edge while the pointer is within reach of it (edgePointAt: not on a point); a click adds a point there, as a
// double-click on the edge does. It stands aside for the handles (a point's or a bend's, which come first), while a
// button is held (a drag), and for a finger, which has no pointer to follow.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Group, Matrix4, Plane, Ray, Shape, ShapeGeometry, Vector2, Vector3, type Intersection, type Object3D, type Raycaster } from 'three'
import { clickSlop, isTouch } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { Id } from '../../core/types'
import { useUI } from '../../core/ui'
import { HANDLE_RIM_COLOR, HANDLE_RIM_OPACITY, handleColor, pixelsPerMetre } from '../handleLook'
import { addShapePoint, edgePointAt, type EdgePoint } from './addPoint'
import { bendHovered } from './bendHover'

/** how wide the + is drawn, in screen pixels */
const PLUS_PX = 14
/** its bars' thickness, as a share of its width */
const BAR = 0.26
/** how far its dark rim reaches past it, as a share of its width */
const RIM = 0.12
/**
 * Where its hit sorts among the others: behind every handle's (a handle's is its miss from the pointer over a thousand,
 * or its true distance; the + gives way to a hovered one below), ahead of the house's surfaces.
 */
const PLUS_DISTANCE = 0.01

const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()
const seen = new Vector3()
const ray = new Ray()
const toLocal = new Matrix4()
const noRaycast = () => null

/**
 * A double-click's second press lands where its first did: one this soon after a click on the + added a point, and
 * this near it, is the +'s too (it does nothing), so it can't fall through to the ground behind and deselect the shape
 * (SPEC v46 rule 15: a double-click on an edge adds one point and stays).
 */
const SECOND_PRESS_MS = 500
const SECOND_PRESS_REACH = 0.3

/** A button held anywhere (a drag) hides the +; the last pointer move says. */
let buttonsDown = false
const trackButtons = (event: PointerEvent) => void (buttonsDown = event.buttons !== 0)

/** A + one unit across, its bars `BAR` thick, grown by `grow` all round. */
function cross(grow: number): ShapeGeometry {
  const [h, t] = [0.5 + grow, BAR / 2 + grow]
  const corners: [number, number][] = [[-t, -h], [t, -h], [t, -t], [h, -t], [h, t], [t, t], [t, h], [-t, h], [-t, t], [-h, t], [-h, -t], [-t, -t]]
  return new ShapeGeometry(new Shape(corners.map(([x, z]) => new Vector2(x, z))))
}

function Cross({ grow, color, opacity, renderOrder }: { grow: number; color: string; opacity: number; renderOrder: number }) {
  const geometry = useMemo(() => cross(grow), [grow])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} renderOrder={renderOrder} raycast={noRaycast}>
      <meshBasicMaterial color={color} transparent opacity={opacity} depthTest={false} depthWrite={false} />
    </mesh>
  )
}

/**
 * `y` is the height of the plane the shape's handles sit on, in the space it is mounted in (a floor's group is lifted to
 * its level's base): the pointer's ray is read in that space too.
 */
export function EdgePlus({ kind, id, y }: { kind: 'floor' | 'roof'; id: Id; y: number }) {
  const mark = useRef<Group>(null)
  const found = useRef<EdgePoint | null>(null)
  /** where on the plane the pointer was when it found the spot */
  const pointer = useRef({ x: 0, z: 0 })
  /** the house the spot was found on: once it changes (an undo), the + waits for the pointer's next move */
  const foundOn = useRef<unknown>(null)
  const over = useRef(false)
  /** where (on the plane, mounted space) and when the last click on it added a point */
  const added = useRef<{ x: number; z: number; time: number } | null>(null)
  const swallow = useRef(false)

  useEffect(() => {
    window.addEventListener('pointermove', trackButtons, true)
    window.addEventListener('pointerdown', trackButtons, true)
    window.addEventListener('pointerup', trackButtons, true)
    return () => {
      window.removeEventListener('pointermove', trackButtons, true)
      window.removeEventListener('pointerdown', trackButtons, true)
      window.removeEventListener('pointerup', trackButtons, true)
    }
  }, [])

  // Hit wherever the ray crosses the shape's plane by one of its edges, so it follows the pointer, not a mesh.
  function raycast(this: Object3D, raycaster: Raycaster, intersects: Intersection[]): void {
    found.current = null
    swallow.current = false
    const ui = useUI.getState()
    if (isTouch() || ui.hoveredNode || bendHovered()) return
    level.constant = -y
    ray.copy(raycaster.ray).applyMatrix4(toLocal.copy(this.matrixWorld).invert())
    if (!ray.intersectPlane(level, hit)) return
    const doc = useHouse.getState().doc
    const spot = edgePointAt(doc, kind, id, { x: hit.x, z: hit.z })
    const last = added.current
    if (!spot) {
      if (!last || performance.now() - last.time > SECOND_PRESS_MS || Math.hypot(hit.x - last.x, hit.z - last.z) > SECOND_PRESS_REACH) return
      swallow.current = true
      intersects.push({ distance: PLUS_DISTANCE, point: hit.clone().applyMatrix4(this.matrixWorld), object: this })
      return
    }
    found.current = spot
    foundOn.current = doc
    pointer.current = { x: hit.x, z: hit.z }
    mark.current?.position.set(spot.at.x, y, spot.at.z)
    intersects.push({ distance: PLUS_DISTANCE, point: new Vector3(spot.at.x, y, spot.at.z).applyMatrix4(this.matrixWorld), object: this })
  }

  // Shown while hovered and nothing stands in front of it; kept the same size on screen, as a handle is.
  useFrame(({ camera, size }) => {
    const plus = mark.current
    if (!plus) return
    const fresh = found.current !== null && foundOn.current === useHouse.getState().doc
    plus.visible = over.current && fresh && !buttonsDown && !useUI.getState().hoveredNode && !bendHovered()
    if (!plus.visible) return
    const depth = -plus.getWorldPosition(seen).applyMatrix4(camera.matrixWorldInverse).z
    plus.scale.setScalar(PLUS_PX / pixelsPerMetre(camera, size.height, depth))
  })

  const add = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (swallow.current || event.delta > clickSlop()) return
    const spot = found.current
    if (spot && addShapePoint(kind, id, spot.at)) added.current = { ...pointer.current, time: performance.now() }
  }

  // A mesh with a raycast of its own, drawing nothing itself: so the group gestures read it as a handle and leave its
  // press alone (group/view.ts isHandle), as R3F does for the meshes behind it.
  return (
    <mesh
      raycast={raycast}
      onPointerOver={() => void (over.current = true)}
      onPointerOut={() => void (over.current = false)}
      // The press is the +'s: the floor or ground under it must not start a drag or a selection.
      onPointerDown={(event) => event.stopPropagation()}
      onClick={add}
    >
      {/* Its own material never draws (an empty mesh would ask the renderer for points it has none of). */}
      <meshBasicMaterial visible={false} />
      <group ref={mark} visible={false} rotation-x={-Math.PI / 2}>
        <Cross grow={RIM} color={HANDLE_RIM_COLOR} opacity={HANDLE_RIM_OPACITY} renderOrder={10} />
        <Cross grow={0} color={handleColor(false)} opacity={1} renderOrder={11} />
      </group>
    </mesh>
  )
}
