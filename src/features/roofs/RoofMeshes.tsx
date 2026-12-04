// The saved roofs. A click selects one in the select tool; otherwise they stay out of the way.
import type { ThreeEvent } from '@react-three/fiber'
import { Edges } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { flatRoofGeometry, gableRoofGeometry } from './roofGeometry'
import { roofMaterials } from './roofMaterials'
import { useRoofDraft } from './roofDraft'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const noRaycast = () => null

function RoofMesh({ roof }: { roof: RoofShape }) {
  // While a node is dragged, the roof shows the dragged outline.
  const drag = useRoofDraft((s) => (s.drag?.id === roof.id ? s.drag.nodes : null))
  const selected = useUI((s) => s.selection?.kind === 'roof' && s.selection.id === roof.id)
  const selecting = useUI((s) => s.tool === 'select')

  const nodes = drag ?? roof.nodes
  const invalid = drag !== null && closingError(drag, roof.style) !== null
  const materials = roofMaterials(invalid)
  const geometry = useMemo(
    () =>
      roof.style === 'flat'
        ? flatRoofGeometry(nodes)
        : gableRoofGeometry(nodes, roof.pitchDeg, roof.ridgeAlongFirstEdge),
    [nodes, roof.style, roof.pitchDeg, roof.ridgeAlongFirstEdge],
  )
  useEffect(() => () => geometry.dispose(), [geometry])

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'roof', id: roof.id })
  }

  return (
    <mesh
      geometry={geometry}
      material={roof.style === 'flat' ? materials.slab : [materials.slope, materials.ends]}
      castShadow
      receiveShadow
      // Only the select tool takes clicks here; under the roof tool they fall through to the ground.
      onClick={selecting ? select : undefined}
    >
      {selected ? <Edges color={COLOR_POP} lineWidth={2} raycast={noRaycast} /> : null}
    </mesh>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoRoofMesh = memo(RoofMesh, (before, after) => JSON.stringify(before.roof) === JSON.stringify(after.roof))

export function RoofMeshes() {
  const roofs = useHouse((s) => s.doc.roofs)
  return Object.values(roofs).map((roof) => <MemoRoofMesh key={roof.id} roof={roof} />)
}
