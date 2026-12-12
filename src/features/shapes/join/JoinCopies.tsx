// A repeat's copies of a join as unions, one per copy step (SPEC v16 rule 17 with a repeat). Each is the JoinMesh pattern:
// the union of that step's copies, with the join's finish, cut by the cut shapes (keyed by the copy's own key), picked
// as its repeat. RepeatLayer draws the members' copies one by one only where no union is drawn.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferGeometry, Matrix4, Mesh } from 'three'
import { useLevelPlace } from '../../../core/levels'
import { pickData } from '../../../core/pick'
import { useHouse } from '../../../core/store'
import type { Id } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { virtualId } from '../../../core/virtual'
import { isHidden } from '../../../core/visibility'
import { wallMaterial } from '../../walls/materials'
import { useCutGeometry } from '../cut/useCut'
import { needJoinLibrary, setJoinFailed, useJoinState } from './joinStore'
import { copyPoses, repeatCopyPlan, type RepeatJoin, type RepeatJoinCopy } from './repeatJoins'
import { displayGeometry } from './solidDraw'
import { placedParts, unionOf } from './unionOf'
import { clickSlop } from '../../../core/pointer'

const noRaycast = () => null
const IDENTITY = new Matrix4()
/** what a cut is given when there is no union to cut: never drawn, as the cut has nothing to show then */
const EMPTY = new BufferGeometry()

function CopyUnion({ repeatId, group, copy }: { repeatId: Id; group: RepeatJoin; copy: RepeatJoinCopy }) {
  const doc = useHouse((s) => s.doc)
  const first = group.members[0]
  const place = useLevelPlace(first.levelId)
  const hidden = group.members.some((member) => isHidden(doc, 'shape', member))
  const tool = useUI((s) => s.tool)
  const poses = copyPoses(doc, group, copy)
  const placed = placedParts(group.members.map((shape, k) => ({ shape, elements: poses[k].elements })))
  const union = useMemo(() => unionOf(placed), [placed])
  const drawn = useMemo(() => (union instanceof Error ? null : displayGeometry(union)), [union])
  useEffect(
    () => () => {
      if (!(union instanceof Error)) union.dispose()
    },
    [union],
  )
  useEffect(() => () => drawn?.dispose(), [drawn])
  // The copy's own key names its failure, so a failed copy's members draw one by one (RepeatLayer) and say so once.
  const failed = union instanceof Error
  useEffect(() => {
    setJoinFailed(copy.key, failed)
    return () => setJoinFailed(copy.key, false)
  }, [copy.key, failed])
  // Cut shapes cut the copy's union, as they cut the original's (keyed by the copy's own key).
  const carved = useCutGeometry(failed ? null : `copy:${copy.key}:${placed}`, drawn ?? EMPTY, IDENTITY)
  if (failed || hidden || place.relation === 'above') return null

  const live = tool === 'select' || tool === 'paint'
  // Selecting tools only; a click selects the repeat, as a copy's click does.
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'repeat', id: repeatId })
  }
  return (
    <mesh
      geometry={carved}
      material={wallMaterial(first.finish)}
      castShadow
      receiveShadow
      raycast={live ? Mesh.prototype.raycast : noRaycast}
      userData={pickData({ selection: { kind: 'shape', id: virtualId(repeatId, ...copy.cell, first.id) }, part: 'body' })}
      onClick={tool === 'select' && live ? select : undefined}
    />
  )
}

/** The copies of every join in every repeat, as unions, once the cut library is in. */
export function JoinCopies() {
  const doc = useHouse((s) => s.doc)
  const ready = useJoinState((s) => s.ready)
  const plan = useMemo(() => repeatCopyPlan(doc, ready, {}), [doc, ready])
  useEffect(() => {
    if (plan.unions.length) needJoinLibrary()
  }, [plan.unions.length])
  return (
    <>
      {plan.unions.map(({ repeatId, group, copy }) => (
        <CopyUnion key={copy.key} repeatId={repeatId} group={group} copy={copy} />
      ))}
    </>
  )
}
