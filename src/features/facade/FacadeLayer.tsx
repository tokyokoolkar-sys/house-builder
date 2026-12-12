// The facade layers as drawn (SPEC v16 rules 13 and 14): one instanced mesh per side for louvres and boards; a
// screen's panels are one mesh each, since each carries its hole texture repeated to its own size. Hidden, locked
// and cut like the wall it stands on.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, CanvasTexture, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import { bottomOf, useLevelPlace, wallTop } from '../../core/levels'
import { pickData } from '../../core/pick'
import { useView } from '../../core/view'
import type { Side, TrimFinish, Wall } from '../../core/types'
import type { PartName } from '../../core/pick'
import { useUI } from '../../core/ui'
import { useIsHidden } from '../../core/visibility'
import { surfaceMaterial } from '../finishes/materials'
import { useWallCutHeight } from '../walls/cutStore'
import { facadeMembers, type FacadeMember } from './facadeGeometry'

const SIDES: Side[] = ['left', 'right']
const UNIT_BOX = new BoxGeometry(1, 1, 1)
const noRaycast = () => null
/** A screen hole's radius as a share of its cell. */
const HOLE_SHARE = 0.3

/** One tile of a screen's holes: a round hole in the middle of a white cell; the holes are transparent. */
function holeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 64, 64)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.arc(32, 32, 64 * HOLE_SHARE, 0, Math.PI * 2)
  ctx.fill()
  return new CanvasTexture(canvas)
}

/** A member's size and place: its length along its first edge, its thickness across the other, centred on its height. */
function placeOf({ corners, y0, y1 }: FacadeMember) {
  const cx = corners.reduce((sum, p) => sum + p.x, 0) / 4
  const cz = corners.reduce((sum, p) => sum + p.z, 0) / 4
  const dx = corners[1].x - corners[0].x
  const dz = corners[1].z - corners[0].z
  return {
    position: new Vector3(cx, (y0 + y1) / 2, cz),
    turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-dz, dx)),
    length: Math.hypot(dx, dz),
    height: y1 - y0,
    thickness: Math.hypot(corners[2].x - corners[1].x, corners[2].z - corners[1].z),
  }
}

/** The brush's name for a side's layer: a member picks its side's part of the wall. */
const partOf = (side: Side): PartName => (side === 'left' ? 'facadeA' : 'facadeB')

/** Louvres or boards: every member of one side as one instanced draw call. */
function Instances({ members, finish, part, raycast }: { members: FacadeMember[]; finish: TrimFinish; part: PartName; raycast: Mesh['raycast'] }) {
  const material = useMemo(() => surfaceMaterial('trim', finish), [finish])
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    members.forEach((member, i) => {
      const { position, turn, length, height, thickness } = placeOf(member)
      mesh.setMatrixAt(i, new Matrix4().compose(position, turn, new Vector3(length, height, thickness)))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [members])
  // Keyed by count: an instanced mesh's count cannot change in place.
  return <instancedMesh key={members.length} ref={ref} args={[UNIT_BOX, material, members.length]} raycast={raycast} userData={pickData({ part })} />
}

/** One screen panel: its holes are an alpha-tested texture repeated once per spacing. */
function ScreenPanel({ member, finish, spacing, part, raycast }: { member: FacadeMember; finish: TrimFinish; spacing: number; part: PartName; raycast: Mesh['raycast'] }) {
  const { position, turn, length, height, thickness } = placeOf(member)
  const material = useMemo(() => {
    const base = surfaceMaterial('trim', finish)
    const holes = holeTexture()
    holes.repeat.set(length / spacing, height / spacing)
    base.alphaMap = holes
    base.alphaTest = 0.5
    return base
  }, [finish, length, height, spacing])
  useLayoutEffect(() => () => material.alphaMap?.dispose(), [material])
  return (
    <mesh position={position} quaternion={turn} scale={[length, height, thickness]} raycast={raycast} material={material} geometry={UNIT_BOX} userData={pickData({ part })} />
  )
}

/** One wall's layers on both faces. Its group stands on its level's floor, as the wall does. */
function WallFacades({ wall }: { wall: Wall }) {
  const hidden = useIsHidden('wall', wall)
  const cutHeight = useWallCutHeight(wall.id)
  const { base, relation } = useLevelPlace(wall.levelId)
  const active = relation === 'active'
  const picking = useUI((s) => s.tool === 'select' || s.tool === 'paint')
  const selecting = useUI((s) => s.tool === 'select')
  // The house as shown: a repeat's copies have their own walls in it (SPEC v12), and each copy draws its layer.
  const doc = useView((v) => v)
  const cutTop = bottomOf(wall) + cutHeight
  const layers = useMemo(
    () => SIDES.flatMap((side) => {
      const layer = wall.facade?.[side]
      return layer ? [{ side, layer, members: facadeMembers(doc, wall, side, cutTop) }] : []
    }),
    [doc, wall, cutTop],
  )
  if (relation === 'above' || hidden || wallTop(doc, wall) <= bottomOf(wall)) return null
  const raycast = active || picking ? Mesh.prototype.raycast : noRaycast
  return (
    <group
      position-y={base}
      userData={pickData({ selection: { kind: 'wall', id: wall.id } })}
      onClick={selecting ? (event) => {
        event.stopPropagation()
        useUI.getState().setSelection({ kind: 'wall', id: wall.id })
      } : undefined}
    >
      {layers.map(({ side, layer, members }) => {
        if (members.length === 0) return null
        if (layer.kind !== 'screen') return <Instances key={side} members={members} finish={layer.finish} part={partOf(side)} raycast={raycast} />
        return members.map((member, i) => (
          <ScreenPanel key={`${side}:${i}`} member={member} finish={layer.finish} spacing={layer.spacing} part={partOf(side)} raycast={raycast} />
        ))
      })}
    </group>
  )
}

/** Every wall's facade layers; mounted beside the walls. */
export function FacadeLayer() {
  const walls = useView((v) => v.walls)
  return (
    <>
      {Object.values(walls)
        .filter((wall) => wall.facade)
        .map((wall) => (
          <WallFacades key={wall.id} wall={wall} />
        ))}
    </>
  )
}
