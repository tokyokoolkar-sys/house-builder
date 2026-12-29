// v55 (SPEC v55 rule 39): a solid railing's body by itself, for what is made ahead of a pick.
import { useMemo } from 'react'
import type { HouseDoc, Railing } from '../../core/types'
import { houseView } from '../../core/view'
import { surfaceMaterial } from '../finishes/materials'
import { solidOutlines } from './railingBody'
import { solidBodyGeometry } from './solidBodyGeometry'

/** As RailingMeshes makes it. */
export function SolidBody({ doc, railing }: { doc: HouseDoc; railing: Railing }) {
  const geometry = useMemo(() => solidBodyGeometry(solidOutlines(houseView(doc), railing), railing.height), [doc, railing])
  return <mesh geometry={geometry} material={surfaceMaterial('trim', railing.finish)} receiveShadow />
}
