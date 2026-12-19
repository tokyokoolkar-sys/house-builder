// v43 (SPEC v43 J3): what is left of an upper wall's rest where the level's slabs fill the rest of its strip.
import type { ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Matrix4 } from 'three'
import { SLAB_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Vec2 } from '../../core/types'
import type { UprightRuns } from '../finishes/levelRuns'
import { uprightFaceUVs } from '../finishes/uv'
import { slabTriangles } from '../floors/slab'
import { useCutGeometry } from '../shapes/cut/useCut'
import { wallMaterial } from './materials'

type RestPiecesProps = Pick<ThreeElements['mesh'], 'raycast'> & {
  /** wallRestKey: the polygons left, as text */
  pieces: string
  /** where the wall's floor is, for the cut shapes (the whole rest's cutY, a slab's thickness higher) */
  floor: number
  /** v43 (SPEC v43 J2): the wall's runs, which the pieces' sides lie in */
  runs: UprightRuns
}

/**
 * The pieces as one closed solid each, a slab's thickness under the wall's floor, in the chalk the whole rest wears,
 * carved by the cut shapes as it is.
 */
export function RestPieces({ pieces, floor, raycast, runs }: RestPiecesProps) {
  const geometry = useMemo(() => {
    const polygons = JSON.parse(pieces) as Vec2[][][]
    const corners: number[] = []
    for (const [outline, ...holes] of polygons) corners.push(...slabTriangles(outline, holes, -SLAB_THICKNESS, 0).positions)
    const built = new BufferGeometry()
    built.setAttribute('position', new BufferAttribute(Float32Array.from(corners), 3))
    built.computeVertexNormals()
    // v43 (SPEC v43 J2): v counts from the house's ground (the pieces stand on the wall's floor), u along the wall's runs.
    return uprightFaceUVs(built, undefined, { lift: floor, runs: runs.runs })
  }, [pieces, floor, runs])
  useEffect(() => () => geometry.dispose(), [geometry])
  const shown = useCutGeometry(`rest:${pieces}:${runs.key}`, geometry, new Matrix4().makeTranslation(0, floor, 0))
  return <mesh geometry={shown} material={wallMaterial(DEFAULT_FINISH.wall())} castShadow receiveShadow raycast={raycast} />
}
