// A join's solid members drawn as one (SPEC v16 rule 17): the manifold union of their solids in world space, with the
// first member's finish, cut by the cut shapes like any solid. The members themselves draw nothing (ShapeMeshes), so
// the union is what a click, a brush and a body drag meet. A union that cannot be made draws its members apart instead.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferGeometry, Matrix4, Mesh, Plane, Vector3 } from 'three'
import { unionGeometry } from '../../../core/csg'
import { useLevelPlace } from '../../../core/levels'
import { pickData } from '../../../core/pick'
import { useHouse } from '../../../core/store'
import type { FreeShape, HouseDoc, Id, Selection } from '../../../core/types'
import { isEditing, useUI } from '../../../core/ui'
import { useView } from '../../../core/view'
import { useIsHidden } from '../../../core/visibility'
import { eventSnapRadius } from '../../snapping'
import { wallMaterial } from '../../walls/materials'
import { useCutGeometry } from '../cut/useCut'
import { shapeLocalGeometry, shapePose, type ShapeSolid } from '../geometry'
import { beginShapeMove, CLICK_SLOP_PX, endShapeDrag, moveShapeTo, pastClickSlop, useShapeDrag } from '../shapeDrag'
import { needJoinLibrary, setJoinFailed, useJoinState } from './joinStore'
import { unionGroups } from './joins'
import { displayGeometry } from './solidDraw'

const noRaycast = () => null
const IDENTITY = new Matrix4()
/** what a cut is given when there is no union to cut: never drawn, as the cut has nothing to show then */
const EMPTY = new BufferGeometry()

/** The move's grip plane, re-levelled to the press's height on every move (as ShapeMeshes). */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** Each member as its solid and pose, in world space, as JSON: the union is made again only when one of them changes. */
function placedMembers(doc: HouseDoc, members: readonly FreeShape[]): string {
  return JSON.stringify(
    members.map((shape) => [JSON.stringify({ kind: shape.kind, mode: shape.mode, size: shape.size, outline: shape.outline } satisfies ShapeSolid), shapePose(doc, shape).elements]),
  )
}

/** The union of placed members (see placedMembers), or the reason it could not be made. */
function unionOf(placed: string): BufferGeometry | Error {
  const parts: BufferGeometry[] = []
  try {
    for (const [solid, elements] of JSON.parse(placed) as [string, number[]][]) {
      const local = shapeLocalGeometry(JSON.parse(solid) as ShapeSolid)
      parts.push(local.applyMatrix4(new Matrix4().fromArray(elements)))
    }
    return unionGeometry(parts)
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  } finally {
    for (const part of parts) part.dispose()
  }
}

function JoinMesh({ join, members }: { join: Id; members: readonly FreeShape[] }) {
  const first = members[0]
  const doc = useHouse((s) => s.doc)
  const place = useLevelPlace(first.levelId)
  const hidden = useIsHidden('shape', first)
  const tool = useUI((s) => s.tool)
  // The whole selection is the members: a press on the union then drags them all, as a single shape's body drag moves it.
  const movable = useUI((s) => !isEditing(s) && s.selected.length === members.length && members.every((m) => s.selected.some((o) => o.kind === 'shape' && o.id === m.id)))
  // While a body drag moves the union, it is drawn where the drag has its members (SPEC v16 rule 17).
  const dragged = useShapeDrag((s) => (s.drag?.group && s.drag.group[0]?.join === join ? s.drag.group : null))
  const shown = dragged ?? members
  const placed = placedMembers(doc, shown)
  const union = useMemo(() => unionOf(placed), [placed])
  const drawn = useMemo(() => (union instanceof Error ? null : displayGeometry(union)), [union])
  useEffect(
    () => () => {
      if (!(union instanceof Error)) union.dispose()
    },
    [union],
  )
  useEffect(() => () => drawn?.dispose(), [drawn])
  // A failed union draws its members apart (ShapeMeshes), and says so once.
  const failed = union instanceof Error
  useEffect(() => {
    setJoinFailed(join, failed)
    return () => setJoinFailed(join, false)
  }, [join, failed])
  // Cut shapes cut the union as they cut a solid: in world space, where the union already stands.
  const carved = useCutGeometry(failed ? null : `join:${join}:${placed}`, drawn ?? EMPTY, IDENTITY)
  if (failed || hidden || place.relation === 'above') return null

  const selecting = tool === 'select'
  const painting = tool === 'paint'
  const measuring = tool === 'measure'
  const selection = { kind: 'shape', id: first.id } as const
  // A click on any member selects all of them (SPEC v16 rule 17), as a group selection does.
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelected(members.map((shape): Selection => ({ kind: 'shape', id: shape.id })))
  }
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || !movable) return
    event.stopPropagation()
    beginShapeMove(first, event, members)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useShapeDrag.getState()
    // Checked before stopPropagation: an arrow's drag passing over the body must reach the arrow.
    if (!drag || drag.kind !== 'move' || drag.id !== first.id || !drag.grip) return
    event.stopPropagation()
    // The button is no longer down (the release went unseen), or the house changed under the drag: give it up.
    if (!(event.buttons & 1) || useHouse.getState().doc !== drag.doc) return endShapeDrag(false)
    if (!pastClickSlop(drag, event)) return
    // The point under the pointer at the press's height: a union pressed high does not jump to the floor behind it.
    gripPlane.constant = -drag.grip.y
    if (!event.ray.intersectPlane(gripPlane, hit)) return
    const at = { x: hit.x, z: hit.z }
    moveShapeTo(at, { radius: eventSnapRadius(event, at, drag.grip.y), ctrlKey: event.nativeEvent.ctrlKey })
  }
  return (
    <mesh
      geometry={carved}
      material={wallMaterial(first.finish)}
      castShadow
      receiveShadow
      raycast={selecting || painting || measuring ? Mesh.prototype.raycast : noRaycast}
      userData={pickData({ selection, part: 'body' })}
      onClick={selecting ? select : undefined}
      onPointerDown={selecting ? press : undefined}
      onPointerMove={selecting ? move : undefined}
    />
  )
}

/** Every join that has members to union, drawn as one solid each, once the cut library is in (it makes the union). */
export function JoinMeshes() {
  const shapes = useView((v) => v.shapes)
  const ready = useJoinState((s) => s.ready)
  const groups = useMemo(() => unionGroups(shapes), [shapes])
  useEffect(() => {
    if (groups.size) needJoinLibrary()
  }, [groups.size])
  if (!ready) return null
  return (
    <>
      {[...groups].map(([join, members]) => (
        <JoinMesh key={join} join={join} members={members} />
      ))}
    </>
  )
}
