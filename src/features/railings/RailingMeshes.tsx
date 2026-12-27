// The saved railings, copies included (a repeat's copies are in the view). Under the select tool a click selects one; under
// the measure tool its parts can be hit. Each railing's parts are drawn as InstancedMeshes, one per part and size, so a
// textured finish lays its texture in metres (SPEC v15 rule 7, as columns do).
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { InstancedMesh, Mesh, MeshStandardMaterial } from 'three'
import { useLevelPlace } from '../../core/levels'
import { useLook } from '../../core/look'
import { pickData } from '../../core/pick'
import { useView } from '../../core/view'
import type { HouseDoc, Id, Railing, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useIsHidden } from '../../core/visibility'
import { useLevelRuns } from '../finishes/levelRuns'
import { surfaceMaterial } from '../finishes/materials'
import { uprightFaceUVs } from '../finishes/uv'
import { siteGlass } from '../glass/glassMaterial'
import { glassOfItem } from '../glass/glassModel'
import { glassUVs } from '../glass/uv'
import { railingBoxes, type RailingBox } from './railingGeometry'
import { solidOutlines } from './railingBody'
import { solidBodyGeometry } from './solidBodyGeometry'
import { useRailingEditDraft } from './railingDrag'
import { groupBySize, groupGeometry, placeInstances, type SizedGroup } from './railingInstances'
import { onePaneUnit, unitUserData } from '../../scene/gi/glass/unitData'
import { GhostOutline } from '../../scene/highlight/GhostOutline'
import { ScreenView } from './screen/ScreenView'
import { screenBoxes } from './screen/screenFace'
import { nearBoxes, useNearby } from './nearby'
import { keepsPress, selects } from './railingPress'
import { INVALID, seeThrough, type Drawn } from '../stairStyles/ghost'
import { StyledPlacedRailing } from '../stairStyles/StyledStair'
import { UNTRACED } from '../../scene/gi/giSource'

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
  /** placed; what is only under the pointer casts no shadow and lights nothing */
  solid: boolean
}

/** Every box of one size, as instances of one geometry. */
function SizedInstances({ group, base, material, pickable, railingId, part, solid }: SizedProps) {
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
    if (!solid) return { [UNTRACED]: true }
    if (glass) return unitUserData(onePaneUnit(`railing:${railingId}:${group.key}`, group.thickness))
    return pickable ? pickData({ selection: { kind: 'railing', id: railingId }, part: 'body' }) : undefined
  }, [solid, glass, pickable, railingId, group.key, group.thickness])
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, group.boxes.length]}
      castShadow={solid && part !== 'glass'}
      receiveShadow={solid}
      // The default must be given back, not left undefined: undefined leaves the no-op on, so a railing drawn under
      // the Railing tool could not be clicked until a reload.
      raycast={pickable ? InstancedMesh.prototype.raycast : noRaycast}
      userData={userData}
    />
  )
}

/** v42 (SPEC v42 rules R2-R5): a solid railing's body, fitted to the house, as one mesh. */
function SolidBody({ outlines, height, base, material, pickable, railingId, levelId, solid }: { outlines: Vec2[][]; height: number; base: number; material: MeshStandardMaterial; pickable: boolean; railingId: string; levelId: Id; solid: boolean }) {
  // v43 (SPEC v43 J2): its sides laid by the one rule, u along its level's runs where it lies in one.
  const runs = useLevelRuns(levelId)
  const geometry = useMemo(() => uprightFaceUVs(solidBodyGeometry(outlines, height, base), undefined, { lift: base, runs: runs.runs }), [outlines, height, base, runs])
  useLayoutEffect(() => () => geometry.dispose(), [geometry])
  const userData = useMemo(() => (pickable ? pickData({ selection: { kind: 'railing', id: railingId }, part: 'body' }) : undefined), [pickable, railingId])
  return (
    <mesh
      geometry={geometry}
      material={material}
      position-y={base}
      castShadow={solid}
      receiveShadow={solid}
      raycast={pickable ? Mesh.prototype.raycast : noRaycast}
      userData={userData}
    />
  )
}

interface RailingViewProps {
  railing: Railing
  /** a solid one's, fitted to the house (solidOutlines) */
  body?: Vec2[][]
  /** the walls one in a style meets, as text (railingWallsNear), where the house as shown is not the one it is to stand in */
  walls?: string
  pickable: boolean
  selecting: boolean
  drawn?: Drawn
}

export function RailingView({ railing, body, walls, pickable, selecting, drawn = 'solid' }: RailingViewProps) {
  const place = useLevelPlace(railing.levelId)
  const solid = drawn === 'solid'
  const boxes = useMemo(() => (solid || railing.kind !== 'screen' ? railingBoxes(railing) : screenBoxes(railing).map((b) => ({ ...b, part: 'steel' as const }))), [railing, solid])
  const base = place.base + (railing.base ?? 0)
  const hidden = useIsHidden('railing', railing)
  // v21: the look drawn, Classic or New (Plan and Elevation are Classic).
  const look = useLook()
  const { kind, style } = railing
  // A style's parts say themselves where they are.
  const shape = useMemo(() => (pickable && !style ? nearBoxes(() => (kind === 'screen' ? screenBoxes(railing) : boxes).map((b) => ({ at: [b.x, base + b.y, b.z], size: [b.length, b.height, b.thickness], yaw: b.yaw }))) : null), [pickable, style, kind, railing, boxes, base])
  const nearby = useNearby(shape)
  // The tag is on the group too: a pane of glass has none of its own.
  const own = useMemo(() => {
    const selection = { kind: 'railing' as const, id: railing.id }
    if (!solid) return {}
    return { userData: pickData({ selection }), ...(selecting ? { onClick: selects(selection), onPointerDown: keepsPress } : {}) }
  }, [railing.id, selecting, solid])
  // What is in the hand shows on any level, as the rest of its group does.
  if ((place.relation === 'above' && solid) || hidden) return null
  // v36 (SPEC v36 rule 14): a screen draws its pattern, never posts, rails or glass. Under the pointer it is its face alone.
  if (kind === 'screen' && solid) {
    return (
      <group ref={nearby} {...own}>
        <ScreenView railing={railing} base={base} pickable={pickable} selecting={selecting} />
      </group>
    )
  }
  // v55 (SPEC v55 rule 16): in its style, drawn from its foot.
  if (style) {
    return (
      <group position-y={base} {...own}>
        <StyledPlacedRailing railing={railing} style={style} walls={walls} pickable={pickable} look={drawn} />
      </group>
    )
  }
  const steel = drawn === 'invalid' ? INVALID : surfaceMaterial('trim', railing.finish, seeThrough(drawn))
  const parts: { part: RailingBox['part']; material: MeshStandardMaterial }[] = [
    { part: 'steel', material: steel },
    { part: 'glass', material: drawn === 'invalid' ? INVALID : solid ? siteGlass(GLASS, glassOfItem(railing), look) : GLASS },
    { part: 'body', material: steel },
  ]
  return (
    <group ref={nearby} {...own}>
      {body && <SolidBody outlines={body} height={railing.height} base={base} material={steel} pickable={pickable} railingId={railing.id} levelId={railing.levelId} solid={solid} />}
      {parts.map(({ part, material }) =>
        groupBySize(boxes.filter((b) => b.part === part && !(body && b.part === 'body'))).map((group) => (
          <SizedInstances key={part + group.key} group={group} base={base} material={material} pickable={pickable} railingId={railing.id} part={part} solid={solid} />
        )),
      )}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoRailing = memo(
  RailingView,
  (before, after) =>
    JSON.stringify(before.railing) === JSON.stringify(after.railing) &&
    JSON.stringify(before.body) === JSON.stringify(after.body) &&
    before.pickable === after.pickable &&
    before.selecting === after.selecting,
)

/** Each view's solid bodies by railing as drawn, so a drag (the edit draft) refits only the railing it moves. */
const fitted = new WeakMap<object, Map<string, Vec2[][]>>()
function bodyOf(view: HouseDoc, railing: Railing): Vec2[][] {
  let bodies = fitted.get(view)
  if (!bodies) fitted.set(view, (bodies = new Map()))
  const key = `${railing.id}|${railing.levelId}|${railing.base ?? 0}|${JSON.stringify(railing.nodes)}`
  let body = bodies.get(key)
  if (!body) bodies.set(key, (body = solidOutlines(view, railing)))
  return body
}

/** A railing under the Railing tool's pointer, drawn as it will stand (SPEC v55 rule 21): it has the look and the height it will have. */
export function RailingGhost({ railing }: { railing: Railing }) {
  // v42 (R2-R5): a solid one's body fitted to the house as drawn, repeat copies included.
  const view = useView((v) => v)
  const body = useMemo(() => (railing.kind === 'solid' ? solidOutlines(view, railing) : undefined), [view, railing])
  return (
    <GhostOutline>
      <RailingView railing={railing} body={body} pickable={false} selecting={false} drawn="ghost" />
    </GhostOutline>
  )
}

export function RailingMeshes() {
  const railings = useView((v) => v.railings)
  // A handle's drag is drawn where it has the railing, until release.
  const edit = useRailingEditDraft((s) => s.edit)
  const tool = useUI((s) => s.tool)
  const selecting = tool === 'select'
  const pickable = selecting || tool === 'measure'
  // v42 (R2-R5): each solid railing's body fitted to the house it stands in (the walls under it, the edge it stands by).
  const view = useView((v) => v)
  const shown = Object.values(railings).map((railing) => (edit?.railing.id === railing.id ? edit.railing : railing))
  const bodies = useMemo(
    () => new Map(shown.filter((r) => r.kind === 'solid').map((r) => [r.id, bodyOf(view, r)])),
    [view, edit], // eslint-disable-line react-hooks/exhaustive-deps
  )
  return (
    <>
      {shown.map((railing) => (
        // v55 (SPEC v55 rule 15): the brush paints a styled railing's two parts, so it must find them.
        <MemoRailing key={railing.id} railing={railing} body={bodies.get(railing.id)} pickable={pickable || (tool === 'paint' && railing.style !== undefined)} selecting={selecting} />
      ))}
    </>
  )
}
