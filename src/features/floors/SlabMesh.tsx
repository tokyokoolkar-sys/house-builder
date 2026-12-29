// An upper level's floor as a solid: its material on top, and an edge and underside in a wall finish (chalk unless told).
import type { ThreeElements } from '@react-three/fiber'
import { useMemo } from 'react'
import { Matrix4 } from 'three'
import { AUTO_FLOOR_Y } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pickData, type PartName, type PartTag, type PickTag } from '../../core/pick'
import type { FloorFinish, Id, Vec2, WallFinish } from '../../core/types'
import { useRunsNear } from '../finishes/levelRuns'
import { uprightFaceUVs } from '../finishes/uv'
import { useCutGeometry } from '../shapes/cut/useCut'
import { useBodiesNear, useLevelHoles, useOpenSlabGeometry, useSlabGeometry, useSlabPlan } from './floorGeometry'
import { floorMaterial, GLASS_RENDER_ORDER, isGlassFloor } from './materials'
import { cutGroup, LEDGE, type OwnedHole, type SlabSide } from './slabFaces'
import { useSlabFaces } from './useSlabFaces'

type SlabMeshProps = Omit<ThreeElements['mesh'], 'geometry' | 'material' | 'userData'> & {
  outline: readonly Vec2[]
  holes: readonly Vec2[][]
  material: FloorFinish
  /** the edge and underside; the chalk of an unpainted wall when left out */
  edge?: WallFinish
  /** v56 (SPEC v56 rule 2): `edge` is a paint of the slab's own or its storey's: no wall standing on it goes before it */
  painted?: boolean
  /** v56 (SPEC v56 rule 3): those of the holes a part of the house makes, each with it */
  owned?: readonly OwnedHole[]
  /** what it is, and what its top and its edge are of it */
  tag?: (PickTag | PartTag) & { parts: readonly [PartName | null, PartName | null] }
  /** how far above the level's floor the top stands */
  top?: number
  /** v42: how far above the level's floor the underside is; left out, a slab's thickness below it */
  bottom?: number
  /** the level's floor, where the group holding the slab stands: cut shapes carve the slab there; left out, never cut */
  base?: number
  /** v43 (SPEC v43 J3): the slab's level, whose walls standing on its floor its sides give way to there; left out, none */
  levelId?: Id
}

const CHALK = DEFAULT_FINISH.wall()
const NO_HOLES: readonly OwnedHole[] = []
/** the slab's groups: its top, and its edge and underside; v56: the sides of a cut hole have one of their own (cutGroup) */
const EDGE = 1

/** Measured from its level's floor, so it goes in a group at the level's base. */
export function SlabMesh({ outline, holes, material, edge = CHALK, painted = false, owned = NO_HOLES, tag, top, bottom, base, levelId, ...mesh }: SlabMeshProps) {
  const plan = useSlabPlan(outline, holes)
  const geometry = useSlabGeometry(plan, top, bottom)
  // A glass floor's sides are glass too (SPEC v24 rule 3); it casts and takes no shadow, so the light goes through it.
  const glass = isGlassFloor(material)
  // v43 (SPEC v43 J3): as drawn, open where its sides give way to the walls on the floor; cut shapes carve the closed one.
  // Glass joins only glass (Q7): a glass slab keeps its sides, as the walls' rests keep theirs over it.
  // v56: only those by its own sides, and below only their runs, so a wall moved elsewhere in the storey leaves it as it is.
  const sides = geometry.userData.sides as SlabSide[]
  const { beside, through } = useBodiesNear(glass ? undefined : levelId, sides)
  const open = useOpenSlabGeometry(plan, beside, top, bottom, through)
  // The slab's own coordinates put the edge's upright faces on x and z alone, which would streak its pattern.
  // v43 (SPEC v43 J2): v counts from the house's ground (the slab's group stands at its level's base), u along the
  // level's runs.
  const lift = base ?? 0
  const runs = useRunsNear(levelId, sides, LEDGE)
  const laid = useMemo(() => uprightFaceUVs(geometry, EDGE, { lift, runs: runs.runs }), [geometry, lift, runs])
  const laidOpen = useMemo(() => (open ? uprightFaceUVs(open, EDGE, { lift, runs: runs.runs }) : laid), [open, laid, lift, runs])
  // A cut shape passing through it opens a hole (SPEC v14 rule 17); the slab is a closed solid as it is drawn.
  const key = base === undefined ? null : `slab:${plan.key}:${top ?? 'auto'}${bottom === undefined ? '' : `:${bottom}`}:${runs.key}`
  // Its top is read as the level's floor, which it stands a hair over: a doorway standing on the floor leaves it whole.
  const floor = { level: base ?? 0, top: (base ?? 0) + (top ?? AUTO_FLOOR_Y) }
  const shown = useCutGeometry(key, laid, new Matrix4().makeTranslation(0, base ?? 0, 0), {
    faceGroup: ({ id }) => (glass || levelId === undefined ? EDGE : cutGroup(id)),
    floor,
    uncut: laidOpen,
  })
  // v56 (SPEC v56 rules 2 and 3): its faces told apart, each in its paint. A glass slab's sides stay glass, all one.
  const faced = useSlabFaces({ whole: laidOpen, shown, sides, outline, levelId: glass ? undefined : levelId, holes: owned, edge, painted, lift, runs })
  const faces = glass ? [floorMaterial(material), floorMaterial(material)] : [floorMaterial(material), ...faced.materials]
  return (
    <mesh
      {...mesh}
      geometry={faced.geometry}
      material={faces}
      userData={tag && pickData({ ...tag, parts: faces.map((_, i) => tag.parts[Math.min(i, 1)]) })}
      castShadow={!glass}
      receiveShadow={!glass}
      renderOrder={glass ? GLASS_RENDER_ORDER : 0}
    />
  )
}

interface HoledSlabProps extends Omit<SlabMeshProps, 'holes' | 'owned' | 'levelId'> {
  levelId: Id
  /** what else is cut out of it: where another slab stands instead */
  cuts: readonly Vec2[][]
  /** the level's voids open it too, besides its stairs */
  voids?: boolean
}

/**
 * v55 (SPEC v55 rule 31): a slab with the level's holes that touch it. It asks for them itself, so while an arrow holds a stair
 * only the slabs its hole touches are made anew, and nothing round them (rooms, outlines, finishes) is worked out again.
 */
export function HoledSlab({ voids = false, cuts, ...slab }: HoledSlabProps) {
  const own = useLevelHoles(slab.levelId, voids, slab.outline)
  const holes = useMemo(() => [...own.map(({ ring }) => ring), ...cuts], [own, cuts])
  return <SlabMesh {...slab} holes={holes} owned={own} />
}
