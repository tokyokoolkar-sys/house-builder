// v43 (SPEC v43 J3): what is left of an upper wall's rest where the level's slabs fill the rest of its strip.
import type { ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three'
import { SLAB_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pickData, type PartName } from '../../core/pick'
import type { Side, Vec2, Wall, WallFinish } from '../../core/types'
import type { UprightRuns } from '../finishes/levelRuns'
import { uprightFaceUVs } from '../finishes/uv'
import { slabTriangles } from '../floors/slab'
import { wallSideOf } from '../shapes/cut/targets'
import { useCutGeometry } from '../shapes/cut/useCut'
import { wallPrisms } from './footprint'
import type { WallEnd } from './joins'
import { wallMaterial } from './materials'
import { facePart, finishesAt, wallSkin } from './wallShape'

type RestPiecesProps = Pick<ThreeElements['mesh'], 'raycast'> & {
  /** stripWall: the wall as its strip is painted */
  wall: Wall
  /** how the wall's foot is cut at its ends */
  ends: readonly [WallEnd, WallEnd]
  /** the side its unpainted ends follow (skinSide) */
  outside: Side
  /** wallRestKey: the polygons left, as text */
  pieces: string
  /** where the wall's floor is, for the cut shapes (the whole rest's cutY, a slab's thickness higher) */
  floor: number
  /** v43 (SPEC v43 J2): the wall's runs, which the pieces' sides lie in */
  runs: UprightRuns
}

/** the pieces' groups: the wall's two sides, its ends, and all else (their top and underside, and where they meet a slab) */
const [LEFT, RIGHT, ENDS, CHALK] = [0, 1, 2, 3]
const SIDE_GROUP: Record<Side, number> = { left: LEFT, right: RIGHT }
/** how far off a face of the wall a piece's side may lie and still be in it: past the clipper's grid, short of a slab's lip */
const IN_FACE = 0.001

interface WallFace {
  a: Vec2
  b: Vec2
  group: number
}

/** The upright faces of the wall's whole strip, on the plan. */
const facesOf = (wall: Wall, ends: readonly [WallEnd, WallEnd]): WallFace[] =>
  wallPrisms(wall, [], SLAB_THICKNESS, ends, 0).flatMap(({ corners }) =>
    corners.flatMap((a, i): WallFace[] => {
      const group = a.face === 'left' ? LEFT : a.face === 'right' ? RIGHT : a.face === 'end' ? ENDS : CHALK
      return group === CHALK ? [] : [{ a, b: corners[(i + 1) % corners.length], group }]
    }),
  )

/** Which of the wall's faces a side of a piece lies in: the one there that looks the same way (`out`, any length). */
function groupOf(faces: readonly WallFace[], middle: Vec2, out: Vec2): number {
  const length = Math.hypot(out.x, out.z)
  const face = faces.find(({ a, b }) => {
    const u = { x: b.x - a.x, z: b.z - a.z }
    const run = Math.hypot(u.x, u.z)
    // A prism's corners go round so that (u.z, -u.x) looks out of it.
    if (run < 1e-9 || (u.z * out.x - u.x * out.z) / (run * length) < 0.99) return false
    const at = ((middle.x - a.x) * u.x + (middle.z - a.z) * u.z) / run
    return at > -IN_FACE && at < run + IN_FACE && Math.abs((middle.x - a.x) * u.z - (middle.z - a.z) * u.x) / run < IN_FACE
  })
  return face?.group ?? CHALK
}

/** The pieces as one closed solid each, a slab's thickness under the wall's floor, their triangles by what of the wall they are. */
function restGeometry(polygons: readonly Vec2[][][], faces: readonly WallFace[]): BufferGeometry {
  const groups: number[][] = [[], [], [], []]
  for (const [outline, ...holes] of polygons) {
    const { positions } = slabTriangles(outline, holes, -SLAB_THICKNESS, 0)
    for (let i = 0; i < positions.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) => new Vector3().fromArray(positions, i + k))
      const out = b.clone().sub(a).cross(c.clone().sub(a))
      // The middle of the side on the plan: of the two of its corners that stand over different points.
      const other = Math.hypot(b.x - a.x, b.z - a.z) > Math.hypot(c.x - a.x, c.z - a.z) ? b : c
      const upright = Math.abs(out.y) < Math.hypot(out.x, out.z)
      groups[upright ? groupOf(faces, { x: (a.x + other.x) / 2, z: (a.z + other.z) / 2 }, out) : CHALK].push(...positions.subarray(i, i + 9))
    }
  }
  const built = new BufferGeometry()
  built.setAttribute('position', new BufferAttribute(Float32Array.from(groups.flat()), 3))
  let start = 0
  groups.forEach((positions, group) => {
    if (positions.length) built.addGroup(start, positions.length / 3, group)
    start += positions.length / 3
  })
  built.computeVertexNormals()
  return built
}

/**
 * The pieces, carved by the cut shapes as the whole rest is. v56 (SPEC v56 rule 1): each side of them that is a face of the
 * wall wears what the wall wears there, and is that part of it.
 */
export function RestPieces({ wall, ends, outside, pieces, floor, raycast, runs }: RestPiecesProps) {
  // Kept by the wall and its ends; as text, so that another finish alone builds nothing anew.
  const faces = useMemo(() => JSON.stringify(facesOf(wall, ends)), [wall, ends])
  // v43 (SPEC v43 J2): v counts from the house's ground (the pieces stand on the wall's floor), u along the wall's runs.
  const geometry = useMemo(
    () => uprightFaceUVs(restGeometry(JSON.parse(pieces) as Vec2[][][], JSON.parse(faces) as WallFace[]), undefined, { lift: floor, runs: runs.runs }),
    [pieces, faces, floor, runs],
  )
  useEffect(() => () => geometry.dispose(), [geometry])
  const shown = useCutGeometry(`rest:${pieces}:${faces}:${runs.key}`, geometry, new Matrix4().makeTranslation(0, floor, 0), {
    faceGroup: (cutter) => SIDE_GROUP[wallSideOf(wall, cutter)],
  })
  const sides = finishesAt(wall, SLAB_THICKNESS)
  const finishes: WallFinish[] = [sides.left, sides.right, wallSkin(wall, outside).ends(SLAB_THICKNESS), DEFAULT_FINISH.wall()]
  const parts: (PartName | null)[] = [facePart(wall, 'left', SLAB_THICKNESS), facePart(wall, 'right', SLAB_THICKNESS), 'ends', null]
  return <mesh geometry={shown} material={finishes.map(wallMaterial)} userData={pickData({ parts })} castShadow receiveShadow raycast={raycast} />
}
