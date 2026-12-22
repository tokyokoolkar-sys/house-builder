// The glass in the holes through roofs (SPEC v50 rule 15), drawn and hidden with their roofs (RoofsLayer).
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { Mesh, MeshStandardMaterial } from 'three'
import { DEFAULT_FINISH } from '../../../core/finishes'
import { useLevelPlace } from '../../../core/levels'
import { useLook } from '../../../core/look'
import { pickData } from '../../../core/pick'
import { clickSlop } from '../../../core/pointer'
import { useHouse } from '../../../core/store'
import type { FreeShape } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { useView } from '../../../core/view'
import { useIsHidden } from '../../../core/visibility'
import { unitUserData } from '../../../scene/gi/glass/unitData'
import { surfaceMaterial } from '../../finishes/materials'
import { siteGlass } from '../../glass/glassMaterial'
import { glassOfItem } from '../../glass/glassModel'
import { paneCount, paneOpacity } from '../../glass/glassUnit'
import { shapePose, solidOf } from '../geometry'
import { useShapeDrag } from '../shapeDrag'
import { isGlazed, skylightParts, skylightUnit } from './skylight'

const noRaycast = () => null
/** the Classic look's glass, as an opening's: panes one behind another cover together what one does (SPEC v34 rule 7) */
const OPACITY = 0.35
const classic = new Map<number, MeshStandardMaterial>()
function classicGlass(panes: number): MeshStandardMaterial {
  const made = classic.get(panes) ?? new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, metalness: 0, transparent: true, opacity: paneOpacity(OPACITY, panes), depthWrite: false })
  classic.set(panes, made)
  return made
}
/** a modern window's dark metal, and how it shines (OpeningMeshes OPENING_METAL) */
const FRAME = DEFAULT_FINISH.frame('modern')
const FRAME_METAL = [0.4, 0.6] as const

function Skylight({ shape }: { shape: FreeShape }) {
  const place = useLevelPlace(shape.levelId)
  // While a drag or a handle changes the hole, its glass goes with it.
  const live = useShapeDrag((s) => (s.drag?.id === shape.id ? s.drag.shape : shape))
  const doc = useHouse((s) => s.doc)
  const pose = useMemo(() => shapePose(doc, live), [doc, live])
  // Made again only when what it is made from changes, not for a move.
  const key = JSON.stringify([solidOf(live), live.unit ?? null])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the shape
  const parts = useMemo(() => skylightParts(live), [key])
  useEffect(() => () => [parts.frame, ...parts.panes.map(({ geometry }) => geometry)].forEach((geometry) => geometry?.dispose()), [parts])
  const look = useLook()
  const unit = skylightUnit(live)
  const pane = siteGlass(classicGlass(paneCount(unit)), glassOfItem(live), look, true, unit)
  const selecting = useUI((s) => s.tool === 'select')
  const measuring = useUI((s) => s.tool === 'measure')
  const hidden = useIsHidden('shape', shape)
  const tag = useMemo(() => pickData({ selection: { kind: 'shape', id: shape.id } }), [shape.id])
  const units = useMemo(() => parts.panes.map((one) => ({ ...tag, ...unitUserData(one.unit) })), [parts, tag])
  if (place.relation === 'above' || hidden || !isGlazed(live)) return null

  const common = {
    receiveShadow: true,
    raycast: selecting || measuring ? Mesh.prototype.raycast : noRaycast,
    onClick: selecting
      ? (event: ThreeEvent<MouseEvent>) => {
          if (event.delta > clickSlop()) return
          event.stopPropagation()
          useUI.getState().setSelection({ kind: 'shape', id: shape.id })
        }
      : undefined,
  }
  return (
    <group matrix={pose} matrixAutoUpdate={false}>
      {parts.frame ? <mesh geometry={parts.frame} material={surfaceMaterial('trim', FRAME, { surface: FRAME_METAL })} castShadow userData={tag} {...common} /> : null}
      {parts.panes.map(({ geometry }, i) => (
        <mesh key={i} geometry={geometry} material={pane} userData={units[i]} {...common} />
      ))}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoSkylight = memo(Skylight, (before, after) => JSON.stringify(before.shape) === JSON.stringify(after.shape))

export function Skylights() {
  const shapes = useView((v) => v.shapes)
  // No roof is drawn in Plan (RoofMeshes), nor its glass.
  const plan = useUI((s) => s.cameraMode === 'plan')
  return plan ? null : Object.values(shapes).flatMap((shape) => (isGlazed(shape) ? [<MemoSkylight key={shape.id} shape={shape} />] : []))
}
