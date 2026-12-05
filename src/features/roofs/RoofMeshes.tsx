// The saved roofs. A click selects one in the select tool; otherwise they stay out of the way.
import type { ThreeEvent } from '@react-three/fiber'
import { Edges } from '@react-three/drei'
import { memo, useEffect, useMemo } from 'react'
import { COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { drawnStyle, roofGeometry } from './roofGeometry'
import { roofMaterials } from './roofMaterials'
import { useRoofDraft } from './roofDraft'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const noRaycast = () => null

function RoofMesh({ roof }: { roof: RoofShape }) {
  // While a handle or slider changes it, the roof shows the change.
  const edited = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : null))
  const selected = useUI((s) => s.selection?.kind === 'roof' && s.selection.id === roof.id)
  const selecting = useUI((s) => s.tool === 'select')

  const shown = edited ?? roof
  const invalid = edited !== null && closingError(edited.nodes, edited.style, edited.bulges) !== null
  const materials = roofMaterials(invalid)
  const geometry = useMemo(() => roofGeometry(shown), [shown])
  useEffect(() => () => geometry.dispose(), [geometry])

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'roof', id: roof.id })
  }

  return (
    <mesh
      geometry={geometry}
      material={drawnStyle(shown) === 'flat' ? materials.slab : [materials.slope, materials.ends]}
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
