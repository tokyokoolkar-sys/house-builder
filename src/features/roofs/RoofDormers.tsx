// A roof's dormers (SPEC v17 rule 12), drawn from the roof as shown, so a repeat's copies and a copy carry theirs, and
// hidden with it. Each: two cheeks and, on a gable, the triangle over the front, in the dormer's wall finish; a window
// filling the front, framed as an opening of its style is; its own roof in its roof finish. The main roof is cut where
// it stands (RoofMesh takes the footprints out of its slopes). While the roof is selected, a handle at each front's
// middle moves its dormer along the face; v57 (SPEC v57 rules 16 and 18): a click on a dormer takes it, which gives it its size arrows.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BoxGeometry, Mesh, MeshStandardMaterial, Plane, Vector3 } from 'three'
import { DEFAULT_GLASS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLook } from '../../core/look'
import { pickData } from '../../core/pick'
import { clickSlop } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { Dormer, RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { useAnyShut } from '../../core/visibility'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { siteGlass } from '../glass/glassMaterial'
import { glassUVs } from '../glass/uv'
import { partGeometry } from '../openings/bentGeometry'
import type { OpeningPart } from '../openings/openingModel'
import { ALWAYS, useHandleCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { useWaits } from '../../scene/handled'
import { DormerArrows } from './DormerArrows'
import { useDormerPlacing, withDormer } from './dormerEdit'
import type { EdgeFace } from './edgeSupports'
import { dormerParts, fittedDormers, roofFaces, topOf, type DormerShape } from './dormers'
import { dormerRoofGeometry, dormerWallGeometry, dormerWindowParts } from './dormerGeometry'
import { takeDormer, useHeldDormer } from './heldDormer'
import { RoofHandle } from './RoofHandle'
import { SHINGLE_TILE } from './roofGeometry'
import { lookOf, type RoofLook } from './roofMaterials'
import { ownedUnit, unitUserData } from '../../scene/gi/glass/unitData'

const noRaycast = () => null
const NOT_PICKED = { userData: {}, onClick: undefined }
const HANDLE_RADIUS = 0.12
/** the handle stands this far over the front's foot, so the roof does not hide it */
const HANDLE_LIFT = 0.05

/** the window's glass, as an opening's; v21: the Classic look's (SPEC v21 rule R1) */
const GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false })
/** v5's steel window frames, as OpeningMeshes draws them */
const OPENING_METAL = [0.4, 0.6] as const

function WindowPart({ part, frame, pane, inert, owner }: { part: OpeningPart; frame: MeshStandardMaterial; pane: MeshStandardMaterial; inert: boolean; owner: string | null }) {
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
  const userData = useMemo(() => (part.unit && owner !== null ? unitUserData(ownedUnit(owner, part.unit)) : undefined), [part, owner])
  return (
    <mesh
      position={part.position}
      geometry={geometry}
      material={glass ? pane : frame}
      userData={userData}
      castShadow={part.castShadow && owner !== null}
      receiveShadow={owner !== null}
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
  /** v57: its window takes the pointer too: while a click takes the dormer. Else the pointer goes through it, as it did. */
  windowToo: boolean
  look: RoofLook
}

export function DormerMesh({ dormer, shape, roofId, inert, onClick, windowToo, look }: DormerMeshProps) {
  const parts = useMemo(() => dormerParts(dormer, shape), [dormer, shape])
  const walls = useMemo(() => dormerWallGeometry(parts), [parts])
  const roof = useMemo(() => dormerRoofGeometry(parts, shape), [parts, shape])
  useEffect(() => () => walls.dispose(), [walls])
  useEffect(() => () => roof.dispose(), [roof])
  const windowParts = useMemo(() => dormerWindowParts(dormer, parts), [dormer, parts])
  const frameFinish = DEFAULT_FINISH.frame(dormer.windowStyle)
  const seen = lookOf(look)
  const frame = surfaceMaterial('trim', frameFinish, { ...seen, surface: frameFinish.kind === 'metal' ? OPENING_METAL : undefined })
  const { centre, out } = parts.window
  // v21: a dormer's window has no glass of its own, so New draws the default glass (SPEC v21 rule R2).
  const clear = siteGlass(GLASS, DEFAULT_GLASS, useLook())
  const pane = look === 'solid' ? clear : GLASS
  // To the pointer a dormer is its roof.
  const picked = { userData: pickData({ selection: { kind: 'roof', id: roofId } }), onClick }
  const common = {
    castShadow: look !== 'ghost',
    receiveShadow: look !== 'ghost',
    raycast: inert ? noRaycast : Mesh.prototype.raycast,
    ...picked,
  }
  return (
    <group name={`dormer:${dormer.id}`}>
      <mesh geometry={walls} material={surfaceMaterial('wall', dormer.finish, seen)} {...common} />
      <mesh
        geometry={roof}
        material={surfaceMaterial('roof', dormer.roofFinish, { ...seen, unit: SHINGLE_TILE, plain: dormer.roofFinish.kind === 'membrane' })}
        {...common}
      />
      {/* The window's own z runs out of the front, down the face. */}
      <group position={[centre.x, centre.y, centre.z]} rotation={[0, Math.atan2(out.x, out.z), 0]} {...(windowToo ? picked : NOT_PICKED)}>
        {windowParts.map((part, i) => (
          <WindowPart key={i} part={part} frame={frame} pane={pane} inert={inert} owner={look === 'ghost' ? null : `dormer:${roofId}:${dormer.id}`} />
        ))}
      </group>
    </group>
  )
}

const facePlane = new Plane()
const hit = new Vector3()

/** The handle at a dormer's front middle: dragged, the front's middle follows the pointer over the face, where it fits. */
function DormerHandle({ roof, dormer, shape, top, faces, crowd }: { roof: RoofShape; dormer: Dormer; shape: DormerShape; top: number; faces?: readonly EdgeFace[]; crowd: HandleCrowd }) {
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
      onPick={() => takeDormer(roof.id, dormer.id)}
      crowd={crowd}
      rank={ALWAYS}
    />
  )
}

/** v57: the handles at one dormer of the selected roof: the ball that moves it, and its size arrows while it is held. */
function DormerHandles(props: Omit<Parameters<typeof DormerHandle>[0], 'crowd'>) {
  const { roof, dormer, shape } = props
  const crowd = useHandleCrowd()
  const held = useHeldDormer((s) => s.held?.roofId === roof.id && s.held.dormerId === dormer.id)
  return (
    <>
      <DormerHandle {...props} crowd={crowd} />
      {held ? <DormerArrows roof={roof} dormer={dormer} shape={shape} crowd={crowd} /> : null}
    </>
  )
}

/** Misfits already told about, so a redraw does not say it again. */
const told = new Set<string>()

/**
 * The dormers of a roof as shown (`shown`, a handle's or arrow's change while one is dragged). One that does not fit
 * its face is not drawn, and the console says so (SPEC v17 rule 3). `roof` is the roof as stored, which handles change.
 * v57: `look` is another than solid for those of a roof that waits to be placed. `faces` is RoofMesh's key of the walls' faces the roof is built on (R2), so they stand on the roof as drawn.
 */
export function RoofDormers({ roof, shown, top, faces: key, inert, onClick, look = 'solid' }: { roof: RoofShape; shown: RoofShape; top: number; faces: string; inert: boolean; onClick?: DormerMeshProps['onClick']; look?: RoofLook }) {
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
  // v57: none on what is locked, which its lock keeps as it is.
  const shut = useAnyShut('roof', [roof])
  const handled = handles && stored && !inert && !shut
  // While something waits to be placed, a new dormer on this roof too, the pointer is for that.
  const waits = useWaits()
  const armed = useDormerPlacing((s) => s.roofId !== null)
  /** v57: a click on a dormer takes it where its roof is selected already; any other is the roof's, as it was. */
  const click = (id: string) => (event: ThreeEvent<MouseEvent>) => {
    if (event.delta <= clickSlop() && handled && useDormerPlacing.getState().roofId === null && takeDormer(roof.id, id)) event.stopPropagation()
    else onClick?.(event)
  }
  return (
    <>
      {fitted.map(({ dormer, shape }) => (
        <DormerMesh key={dormer.id} dormer={dormer} shape={shape} roofId={roof.id} inert={inert} onClick={onClick && click(dormer.id)} windowToo={handled} look={look} />
      ))}
      {handled && !waits && !armed ? fitted.map(({ dormer, shape }) => <DormerHandles key={dormer.id} roof={roof} dormer={dormer} shape={shape} top={top} faces={faces} />) : null}
    </>
  )
}
