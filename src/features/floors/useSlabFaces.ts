// v56 (SPEC v56 rules 2 and 3): the drawn slab with its faces told apart and painted (slabFaces.ts), for the slab's mesh.
import { useEffect, useMemo } from 'react'
import type { BufferGeometry, Material } from 'three'
import type { Id, Vec2, WallFinish } from '../../core/types'
import { useView } from '../../core/view'
import type { UprightRuns } from '../finishes/levelRuns'
import { slabEdgeFor } from './materials'
import { carved, facedGeometry, faceFinish, faceLater, facesIn, LAID, linesNear, sideStretches, wallLines, type OwnedHole, type SlabFace, type SlabSide, type Stretch, type WallLine } from './slabFaces'

interface SlabLook {
  /** the slab as drawn while no cut shape meets it, and as it is now: that one, or carved */
  whole: BufferGeometry
  shown: BufferGeometry
  /** the slab's sides on the plan (slabTriangles) */
  sides: readonly SlabSide[]
  outline: readonly Vec2[]
  /** the slab's level; left out, its edge is one paint all round (a glass slab, whose sides are glass) */
  levelId: Id | undefined
  holes: readonly OwnedHole[]
  /** what the slab's edge and underside wear, and whether it is a paint of its own or its storey's, which goes before a wall's */
  edge: WallFinish
  painted: boolean
  /** where the slab's group stands, and the runs its texture is laid by */
  lift: number
  runs: UprightRuns
}

const NO_LINES: WallLine[] = []
const NO_STRETCHES: Stretch[][] = []

/** The faces of the walls that may stand on this slab's edge, the same array while they are the same. */
function useWallLines(levelId: Id | undefined, outline: readonly Vec2[]): WallLine[] {
  const key = useView((view) => {
    const lines = levelId === undefined ? NO_LINES : linesNear(wallLines(view, levelId), outline)
    return lines.length ? JSON.stringify(lines) : ''
  })
  return useMemo(() => (key ? (JSON.parse(key) as WallLine[]) : NO_LINES), [key])
}

/** The geometry to draw and the materials of its groups after the first (the top's): the slab's own edge first. */
export function useSlabFaces({ whole, shown, sides, outline, levelId, holes, edge, painted, lift, runs }: SlabLook): { geometry: BufferGeometry; materials: Material[] } {
  const lines = useWallLines(painted ? undefined : levelId, outline)
  const stretches = useMemo(() => (levelId === undefined ? NO_STRETCHES : sideStretches(sides, lines, holes)), [sides, lines, holes, levelId])
  // A cut's faces come after the whole slab's, so that keeps its geometry through a cut that comes and goes.
  const faces = useMemo(() => facesIn(shown, stretches), [shown, stretches])
  const worn = useView((view) => (levelId === undefined ? '' : JSON.stringify(faces.slice(1).map((face) => faceFinish(view, levelId, face, edge)))))
  const all = [edge, ...(worn ? (JSON.parse(worn) as WallFinish[]) : [])].map(slabEdgeFor)
  // Faces of one paint are drawn as one.
  const materials = [...new Set(all)]
  const rank = all.map((material) => materials.indexOf(material) + 1)
  const faced = { sides, stretches, lift, runs }
  const uncut = useFaced(whole, useMemo(() => facesIn(whole, stretches), [whole, stretches]), rank, faced)
  const cut = useFaced(shown === whole ? null : shown, faces, rank, faced)
  return { geometry: cut ?? uncut!, materials }
}

/** `geometry` with its faces told apart, itself while it has one paint all round (the brush then asks slabFaces.ts); released when another takes its place. */
function useFaced(geometry: BufferGeometry | null, faces: readonly SlabFace[], ranks: readonly number[], { sides, stretches, lift, runs }: Pick<SlabLook, 'sides' | 'lift' | 'runs'> & { stretches: readonly (readonly Stretch[])[] }): BufferGeometry | null {
  const rank = ranks.slice(0, faces.length).join()
  const made = useMemo(() => {
    if (!geometry) return geometry
    const places = rank.split(',').map(Number)
    // A ledge is laid as its wall is, so it is made even in one paint: a pattern has to run on.
    const told = faces.length > 1 && (carved(geometry) || places.some((place) => place !== 1) || stretches.some((list) => list.some(({ out }) => Math.abs(out) > LAID)))
    faceLater(geometry, faces.length > 1 && !told ? { sides, stretches, faces, lift, runs: runs.runs } : null)
    return told ? facedGeometry(geometry, sides, stretches, faces, places, lift, runs.runs) : geometry
  }, [geometry, sides, stretches, faces, rank, lift, runs])
  useEffect(() => () => void (made === geometry || made?.dispose()), [made, geometry])
  return made
}
