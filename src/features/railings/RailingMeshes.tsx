// The saved railings, copies included (a repeat's copies are in the view). Under the select tool a click selects one; under
// the measure tool its parts can be hit. Each railing's parts are drawn as InstancedMeshes, one per part and size, so a
// textured finish lays its texture in metres (SPEC v15 rule 7, as columns do).
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { InstancedMesh, MeshStandardMaterial } from 'three'
import { useLevelPlace } from '../../core/levels'
import { useLook } from '../../core/look'
import { pickData } from '../../core/pick'
import { useView } from '../../core/view'
import type { Railing } from '../../core/types'
import { useUI } from '../../core/ui'
import { useIsHidden } from '../../core/visibility'
import { surfaceMaterial } from '../finishes/materials'
import { siteGlass } from '../glass/glassMaterial'
import { glassOfItem } from '../glass/glassModel'
import { glassUVs } from '../glass/uv'
import { railingBoxes, type RailingBox } from './railingGeometry'
import { useRailingEditDraft } from './railingDrag'
import { groupBySize, groupGeometry, placeInstances, type SizedGroup } from './railingInstances'
import { onePaneUnit, unitUserData } from '../../scene/gi/glass/unitData'
import { ScreenView } from './screen/ScreenView'

const noRaycast = () => null
/** the clear glass the openings use; v21: the Classic look's (SPEC v21 rule R1) */
const GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, transparent: true, opacity: 0.35, depthWrite: false })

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
  // v21: glass keeps its pattern upright (glassUVs); only its coordinates change.
  const glass = part === 'glass'
  const geometry = useMemo(() => (glass ? glassUVs(groupGeometry(group)) : groupGeometry(group)), [group.shape, group.length, group.height, group.thickness, glass]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => geometry.dispose(), [geometry])
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    placeInstances(mesh, group.boxes, base)
  }, [group, base])
  // v35 (SPEC v35 rule 4): glass panels are one-pane units of their drawn thickness, all the instances of one size alike.
  const userData = useMemo(() => {
    if (glass) return unitUserData(onePaneUnit(`railing:${railingId}:${group.key}`, group.thickness))
    return pickable ? pickData({ selection: { kind: 'railing', id: railingId }, part: 'body' }) : undefined
  }, [glass, pickable, railingId, group.key, group.thickness])
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, group.boxes.length]}
      castShadow={part !== 'glass'}
      receiveShadow
      // The default must be given back, not left undefined: undefined leaves the no-op on, so a railing drawn under
      // the Railing tool could not be clicked until a reload.
      raycast={pickable ? InstancedMesh.prototype.raycast : noRaycast}
      userData={userData}
    />
  )
}

function RailingView({ railing, pickable, selecting }: { railing: Railing; pickable: boolean; selecting: boolean }) {
  const place = useLevelPlace(railing.levelId)
  const boxes = useMemo(() => railingBoxes(railing), [railing])
  const base = place.base + (railing.base ?? 0)
  const hidden = useIsHidden('railing', railing)
  // v21: the look drawn, Classic or New (Plan and Elevation are Classic).
  const look = useLook()
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (!selecting || event.delta > 4) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'railing', id: railing.id })
  }
  if (place.relation === 'above' || hidden) return null
  // v36 (SPEC v36 rule 14): a screen draws its pattern, never posts, rails or glass.
  if (railing.kind === 'screen') {
    return (
      <group onClick={selecting ? select : undefined}>
        <ScreenView railing={railing} base={base} pickable={pickable} selecting={selecting} />
      </group>
    )
  }
  const steel = surfaceMaterial('trim', railing.finish)
  const parts: { part: RailingBox['part']; material: MeshStandardMaterial }[] = [
    { part: 'steel', material: steel },
    { part: 'glass', material: siteGlass(GLASS, glassOfItem(railing), look) },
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
