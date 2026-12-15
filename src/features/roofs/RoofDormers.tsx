// A roof's dormers (SPEC v17 rule 12), drawn from the roof as shown, so a repeat's copies and a copy carry theirs, and
// hidden with it. Each: two cheeks and, on a gable, the triangle over the front, in the dormer's wall finish; a window
// filling the front, framed as an opening of its style is; its own roof in its roof finish. The main roof is cut where
// it stands (RoofMesh takes the footprints out of its slopes). While the roof is selected, a handle at each front's
// middle moves its dormer along the face.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, Mesh, MeshStandardMaterial, Plane, Vector3 } from 'three'
import { DEFAULT_GLASS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLook } from '../../core/look'
import { pickData } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { Dormer, RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { siteGlass } from '../glass/glassMaterial'
import { glassUVs } from '../glass/uv'
import { partGeometry } from '../openings/bentGeometry'
import type { OpeningPart } from '../openings/openingModel'
import { withDormer } from './dormerEdit'
import type { EdgeFace } from './edgeSupports'
import { dormerParts, fittedDormers, roofFaces, topOf, type DormerShape } from './dormers'
import { dormerRoofGeometry, dormerWallGeometry, dormerWindowParts } from './dormerGeometry'
import { RoofHandle } from './RoofHandle'
import { SHINGLE_TILE } from './roofGeometry'
import { ownedUnit, unitUserData } from '../../scene/gi/glass/unitData'

const noRaycast = () => null
const HANDLE_RADIUS = 0.12
/** the handle stands this far over the front's foot, so the roof does not hide it */
const HANDLE_LIFT = 0.05

/** the window's glass, as an opening's; v21: the Classic look's (SPEC v21 rule R1) */
const GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false })
/** v5's steel window frames, as OpeningMeshes draws them */
const OPENING_METAL = [0.4, 0.6] as const

function WindowPart({ part, frame, pane, inert, owner }: { part: OpeningPart; frame: MeshStandardMaterial; pane: MeshStandardMaterial; inert: boolean; owner: string }) {
  const [x, y, z] = part.size
  const shaped = part.outline || part.slant ? JSON.stringify({ outline: part.outline, slant: part.slant }) : null
  // v21: glass keeps its pattern upright (glassUVs); only its coordinates change.
  const glass = part.material === 'glass'
  const geometry = useMemo(() => {
    const made = shaped === null ? metricUVs(new BoxGeometry(x, y, z)) : partGeometry({ ...part, ...JSON.parse(shaped) })
    return glass ? glassUVs(made) : made
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the part
  }, [x, y, z, shaped, glass])
  useEffect(() => () => geometry.dispose(), [geometry])
  // v35 (SPEC v35 rule 4): the window's glass is a one-pane unit (Thin) of its drawn thickness, keyed by its dormer.
  const userData = useMemo(() => (part.unit ? unitUserData(ownedUnit(owner, part.unit)) : undefined), [part, owner])
  return (
    <mesh
      position={part.position}
      geometry={geometry}
      material={glass ? pane : frame}
      userData={userData}
      castShadow={part.castShadow}
      receiveShadow
      raycast={inert ? noRaycast : Mesh.prototype.raycast}
    />
  )
}

interface DormerMeshProps {
  dormer: Dormer
  shape: DormerShape
  roofId: string
  inert: boolean
  onClick?: (event: ThreeEvent<MouseEvent>) => void
}

function DormerMesh({ dormer, shape, roofId, inert, onClick }: DormerMeshProps) {
  const parts = useMemo(() => dormerParts(dormer, shape), [dormer, shape])
  const walls = useMemo(() => dormerWallGeometry(parts), [parts])
  const roof = useMemo(() => dormerRoofGeometry(parts, shape), [parts, shape])
  useEffect(() => () => walls.dispose(), [walls])
  useEffect(() => () => roof.dispose(), [roof])
  const windowParts = useMemo(() => dormerWindowParts(dormer, parts), [dormer, parts])
  const frameFinish = DEFAULT_FINISH.frame(dormer.windowStyle)
  const frame = surfaceMaterial('trim', frameFinish, { surface: frameFinish.kind === 'metal' ? OPENING_METAL : undefined })
  const { centre, out } = parts.window
  // v21: a dormer's window has no glass of its own, so New draws the default glass (SPEC v21 rule R2).
  const pane = siteGlass(GLASS, DEFAULT_GLASS, useLook())
  const common = {
    castShadow: true,
    receiveShadow: true,
    raycast: inert ? noRaycast : Mesh.prototype.raycast,
    // A click on a dormer is a click on its roof.
    userData: pickData({ selection: { kind: 'roof', id: roofId } }),
    onClick,
  }
  return (
    <group name={`dormer:${dormer.id}`}>
      <mesh geometry={walls} material={surfaceMaterial('wall', dormer.finish)} {...common} />
      <mesh
        geometry={roof}
        material={surfaceMaterial('roof', dormer.roofFinish, { unit: SHINGLE_TILE, plain: dormer.roofFinish.kind === 'membrane' })}
        {...common}
      />
      {/* The window's own z runs out of the front, down the face. */}
      <group position={[centre.x, centre.y, centre.z]} rotation={[0, Math.atan2(out.x, out.z), 0]}>
        {windowParts.map((part, i) => (
          <WindowPart key={i} part={part} frame={frame} pane={pane} inert={inert} owner={`dormer:${roofId}:${dormer.id}`} />
        ))}
      </group>
    </group>
  )
}

const facePlane = new Plane()
const hit = new Vector3()

/** The handle at a dormer's front middle: dragged, the front's middle follows the pointer over the face, where it fits. */
function DormerHandle({ roof, dormer, shape, top, faces }: { roof: RoofShape; dormer: Dormer; shape: DormerShape; top: number; faces?: readonly EdgeFace[] }) {
  const drag = (event: ThreeEvent<PointerEvent>, from: RoofShape): RoofShape | null => {
    const moving = from.dormers?.find((d) => d.id === dormer.id)
    const face = roofFaces(from, top, faces).find((f) => f.plane === shape.face.plane)
    if (!moving || !face) return null
    const normal = new Vector3(-face.g.x, 1, -face.g.z).normalize()
    facePlane.setFromNormalAndCoplanarPoint(normal, new Vector3(moving.at.x, topOf(face, moving.at), moving.at.z))
    if (!event.ray.intersectPlane(facePlane, hit)) return null
    // Refused where it would not fit: it stays where it last fitted.
    return withDormer(from, { ...moving, at: { x: hit.x, z: hit.z } }, faces)
  }
  return (
    <RoofHandle
      roof={roof}
      name={`dormer:${dormer.id}`}
      position={{ x: dormer.at.x, y: shape.foot + HANDLE_LIFT, z: dormer.at.z }}
      radius={HANDLE_RADIUS}
      label="Move dormer"
      drag={drag}
    />
  )
}

/** Misfits already told about, so a redraw does not say it again. */
const told = new Set<string>()

/**
 * The dormers of a roof as shown (`shown`, a handle's or arrow's change while one is dragged). One that does not fit
 * its face is not drawn, and the console says so (SPEC v17 rule 3). `roof` is the roof as stored, which handles change.
 * `faces` is RoofMesh's key of the walls' faces the roof is built on (R2), so they stand on the roof as drawn.
 */
export function RoofDormers({ roof, shown, top, faces: key, inert, onClick }: { roof: RoofShape; shown: RoofShape; top: number; faces: string; inert: boolean; onClick?: DormerMeshProps['onClick'] }) {
  const faces = useMemo(() => (JSON.parse(key) as EdgeFace[] | null) ?? undefined, [key])
  const fitted = useMemo(() => fittedDormers(shown, top, faces), [shown, top, faces])
  useEffect(() => {
    for (const dormer of shown.dormers ?? []) {
      const key = `${shown.id}:${dormer.id}:${JSON.stringify(dormer.at)}`
      if (fitted.some((f) => f.dormer.id === dormer.id) || told.has(key)) continue
      told.add(key)
      console.warn(`Dormer ${dormer.id} of roof ${shown.id} does not fit its roof face, so it is not drawn`)
    }
  }, [shown, fitted])
  const handles = useUI((s) => s.tool === 'select' && s.selection?.kind === 'roof' && s.selection.id === roof.id)
  const stored = useHouse((s) => s.doc.roofs[roof.id] !== undefined)
  return (
    <>
      {fitted.map(({ dormer, shape }) => (
        <DormerMesh key={dormer.id} dormer={dormer} shape={shape} roofId={roof.id} inert={inert} onClick={onClick} />
      ))}
      {handles && stored && !inert ? fitted.map(({ dormer, shape }) => <DormerHandle key={dormer.id} roof={roof} dormer={dormer} shape={shape} top={top} faces={faces} />) : null}
    </>
  )
}
