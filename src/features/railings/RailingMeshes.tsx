// The saved railings. Under the select tool a click selects one; under the measure tool its parts can be hit. Each
// railing is drawn with one InstancedMesh per part: steel (posts, bars, top rail), glass, and a solid body.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Euler, Vector3 } from 'three'
import { useLevelPlace } from '../../core/levels'
import { pickData } from '../../core/pick'
import { useView } from '../../core/view'
import type { Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { surfaceMaterial } from '../finishes/materials'
import { useIsHidden } from '../../core/visibility'
import { railingBoxes, type RailingBox } from './railingGeometry'

const noRaycast = () => null
const UNIT = new BoxGeometry(1, 1, 1)
/** the clear glass the openings use */
const GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, transparent: true, opacity: 0.35, depthWrite: false })
const MATRIX = new Matrix4()
const QUAT = new Quaternion()
const EULER = new Euler()
const POS = new Vector3()
const SCALE = new Vector3()

interface PartProps {
  boxes: RailingBox[]
  part: RailingBox['part']
  base: number
  material: MeshStandardMaterial
  pickable: boolean
  railingId: string
}

/** One part of a railing: every box of that part as an instance. */
function RailingPart({ boxes, part, base, material, pickable, railingId }: PartProps) {
  const list = useMemo(() => boxes.filter((b) => b.part === part), [boxes, part])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    list.forEach((b, i) => {
      QUAT.setFromEuler(EULER.set(0, b.yaw, 0))
      POS.set(b.x, base + b.y, b.z)
      SCALE.set(b.length, b.height, b.thickness)
      mesh.setMatrixAt(i, MATRIX.compose(POS, QUAT, SCALE))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [list, base])
  if (list.length === 0) return null
  return (
    <instancedMesh
      key={list.length}
      ref={ref}
      args={[UNIT, material, list.length]}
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
  return (
    <group onClick={selecting ? select : undefined}>
      <RailingPart boxes={boxes} part="steel" base={base} material={steel} pickable={pickable} railingId={railing.id} />
      <RailingPart boxes={boxes} part="glass" base={base} material={GLASS} pickable={pickable} railingId={railing.id} />
      <RailingPart boxes={boxes} part="body" base={base} material={steel} pickable={pickable} railingId={railing.id} />
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoRailing = memo(RailingView, (before, after) => JSON.stringify(before.railing) === JSON.stringify(after.railing) && before.pickable === after.pickable && before.selecting === after.selecting)

export function RailingMeshes() {
  const railings = useView((v) => v.railings)
  const tool = useUI((s) => s.tool)
  const selecting = tool === 'select'
  const pickable = selecting || tool === 'measure'
  return (
    <>
      {Object.values(railings).map((railing) => (
        <MemoRailing key={railing.id} railing={railing} pickable={pickable} selecting={selecting} />
      ))}
    </>
  )
}

