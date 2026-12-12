// The saved railings, copies included (a repeat's copies are in the view). Under the select tool a click selects one; under
// the measure tool its parts can be hit. Each railing's parts are drawn as InstancedMeshes, one per part and size, so a
// textured finish lays its texture in metres (SPEC v15 rule 7, as columns do).
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Euler, Vector3 } from 'three'
import { useLevelPlace } from '../../core/levels'
import { pickData } from '../../core/pick'
import { useView } from '../../core/view'
import type { Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { useIsHidden } from '../../core/visibility'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { railingBoxes, type RailingBox } from './railingGeometry'
import { useRailingEditDraft } from './railingDrag'

const noRaycast = () => null
/** the clear glass the openings use */
const GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, transparent: true, opacity: 0.35, depthWrite: false })
const MATRIX = new Matrix4()
const QUAT = new Quaternion()
const EULER = new Euler()
const POS = new Vector3()
const UNIT = new Vector3(1, 1, 1)

/** The boxes of one part that share a size: one InstancedMesh, with its geometry laid in metres. */
interface SizedGroup {
  key: string
  length: number
  height: number
  thickness: number
  boxes: RailingBox[]
}

function groupBySize(boxes: readonly RailingBox[]): SizedGroup[] {
  const groups = new Map<string, SizedGroup>()
  for (const b of boxes) {
    const key = [b.length, b.height, b.thickness].map((v) => v.toFixed(6)).join('|')
    const group = groups.get(key) ?? { key, length: b.length, height: b.height, thickness: b.thickness, boxes: [] }
    group.boxes.push(b)
    groups.set(key, group)
  }
  return [...groups.values()]
}

interface SizedProps {
  group: SizedGroup
  base: number
  material: MeshStandardMaterial
  pickable: boolean
  railingId: string
  part: RailingBox['part']
}

/** Every box of one size, as instances of one geometry. */
function SizedInstances({ group, base, material, pickable, railingId, part }: SizedProps) {
  const ref = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => metricUVs(new BoxGeometry(group.length, group.height, group.thickness)), [group.length, group.height, group.thickness])
  useLayoutEffect(() => () => geometry.dispose(), [geometry])
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    group.boxes.forEach((b, i) => {
      QUAT.setFromEuler(EULER.set(0, b.yaw, 0))
      POS.set(b.x, base + b.y, b.z)
      mesh.setMatrixAt(i, MATRIX.compose(POS, QUAT, UNIT))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [group, base])
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, group.boxes.length]}
      castShadow={part !== 'glass'}
      receiveShadow
      raycast={pickable ? undefined : noRaycast}
      userData={pickable && part !== 'glass' ? pickData({ selection: { kind: 'railing', id: railingId }, part: 'body' }) : undefined}
    />
  )
}

function RailingView({ railing, pickable, selecting }: { railing: Railing; pickable: boolean; selecting: boolean }) {
  const place = useLevelPlace(railing.levelId)
  const boxes = useMemo(() => railingBoxes(railing), [railing])
  const base = place.base + (railing.base ?? 0)
  const hidden = useIsHidden('railing', railing)
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (!selecting || event.delta > 4) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'railing', id: railing.id })
  }
  if (place.relation === 'above' || hidden) return null
  const steel = surfaceMaterial('trim', railing.finish)
  const parts: { part: RailingBox['part']; material: MeshStandardMaterial }[] = [
    { part: 'steel', material: steel },
    { part: 'glass', material: GLASS },
    { part: 'body', material: steel },
  ]
  return (
    <group onClick={selecting ? select : undefined}>
      {parts.map(({ part, material }) =>
        groupBySize(boxes.filter((b) => b.part === part)).map((group) => (
          <SizedInstances key={part + group.key} group={group} base={base} material={material} pickable={pickable} railingId={railing.id} part={part} />
        )),
      )}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoRailing = memo(RailingView, (before, after) => JSON.stringify(before.railing) === JSON.stringify(after.railing) && before.pickable === after.pickable && before.selecting === after.selecting)

export function RailingMeshes() {
  const railings = useView((v) => v.railings)
  // A handle's drag is drawn where it has the railing, until release.
  const edit = useRailingEditDraft((s) => s.edit)
  const tool = useUI((s) => s.tool)
  const selecting = tool === 'select'
  const pickable = selecting || tool === 'measure'
  return (
    <>
      {Object.values(railings).map((railing) => (
        <MemoRailing key={railing.id} railing={edit?.railing.id === railing.id ? edit.railing : railing} pickable={pickable} selecting={selecting} />
      ))}
    </>
  )
}
