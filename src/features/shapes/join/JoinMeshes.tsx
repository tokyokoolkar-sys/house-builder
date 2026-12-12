// A join's solid members drawn as one (SPEC v16 rule 17): the manifold union of their solids in world space, with the
// first member's finish, cut by the cut shapes like any solid. The members themselves draw nothing (ShapeMeshes), so
// the union is what a click and a brush meet. A union that cannot be made draws its members apart instead.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferGeometry, Matrix4, Mesh } from 'three'
import { unionGeometry } from '../../../core/csg'
import { useLevelPlace } from '../../../core/levels'
import { pickData } from '../../../core/pick'
import { useHouse } from '../../../core/store'
import type { FreeShape, Id, Selection } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { useView } from '../../../core/view'
import { useIsHidden } from '../../../core/visibility'
import { wallMaterial } from '../../walls/materials'
import { shapeLocalGeometry, shapePose, type ShapeSolid } from '../geometry'
import { useCutGeometry } from '../cut/useCut'
import { CLICK_SLOP_PX } from '../shapeDrag'
import { displayGeometry } from './solidDraw'
import { setJoinFailed, needJoinLibrary, useJoinState } from './joinStore'
import { unionGroups } from './joins'

const noRaycast = () => null
const IDENTITY = new Matrix4()
/** what a cut is given when there is no union to cut: never drawn, as the cut has nothing to show then */
const EMPTY = new BufferGeometry()

/** Each member as its solid and pose, in world space, as JSON: the union is made again only when one of them changes. */
function placedMembers(members: readonly FreeShape[]): string {
  const doc = useHouse.getState().doc
  return JSON.stringify(members.map((shape) => [JSON.stringify({ kind: shape.kind, mode: shape.mode, size: shape.size, outline: shape.outline } satisfies ShapeSolid), shapePose(doc, shape).elements]))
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
  const place = useLevelPlace(first.levelId)
  const hidden = useIsHidden('shape', first)
  const tool = useUI((s) => s.tool)
  const placed = placedMembers(members)
  const union = useMemo(() => unionOf(placed), [placed])
  const drawn = useMemo(() => (union instanceof Error ? null : displayGeometry(union)), [union])
  useEffect(() => () => {
    if (!(union instanceof Error)) union.dispose()
  }, [union])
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
  return (
    <mesh
      geometry={carved}
      material={wallMaterial(first.finish)}
      castShadow
      receiveShadow
      raycast={selecting || painting || measuring ? Mesh.prototype.raycast : noRaycast}
      userData={pickData({ selection, part: 'body' })}
      onClick={selecting ? select : undefined}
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
