// v43 (SPEC v43 J3): what is left of an upper wall's rest where the level's slabs fill the rest of its strip.
import type { ThreeElements } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { SLAB_THICKNESS } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Vec2 } from '../../core/types'
import { uprightFaceUVs } from '../finishes/uv'
import { slabTriangles } from '../floors/slab'
import { wallMaterial } from './materials'

type RestPiecesProps = Pick<ThreeElements['mesh'], 'raycast'> & {
  /** wallRestKey: the polygons left, as text */
  pieces: string
}

/** The pieces as one closed solid each, a slab's thickness under the wall's floor, in the chalk the whole rest wears. */
export function RestPieces({ pieces, raycast }: RestPiecesProps) {
  const geometry = useMemo(() => {
    const polygons = JSON.parse(pieces) as Vec2[][][]
    const corners: number[] = []
    for (const [outline, ...holes] of polygons) corners.push(...slabTriangles(outline, holes, -SLAB_THICKNESS, 0).positions)
    const built = new BufferGeometry()
    built.setAttribute('position', new BufferAttribute(Float32Array.from(corners), 3))
    built.computeVertexNormals()
    return uprightFaceUVs(built)
  }, [pieces])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry} material={wallMaterial(DEFAULT_FINISH.wall())} castShadow receiveShadow raycast={raycast} />
}
