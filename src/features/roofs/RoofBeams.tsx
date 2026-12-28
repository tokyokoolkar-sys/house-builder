// A pitched roof's beams, drawn as one instanced mesh per roof (SPEC v17 rule 6). Hidden with their roof, drawn from
// the view so repeats and copies show theirs.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, InstancedMesh, Matrix4, Mesh } from 'three'
import { useLevelPlace } from '../../core/levels'
import { useView } from '../../core/view'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { useIsHidden } from '../../core/visibility'
import { surfaceMaterial } from '../finishes/materials'
import { beamMatrix, beamsOf } from './beams'

const noRaycast = () => null
const UNIT_BOX = new BoxGeometry(1, 1, 1)

function RoofBeamSet({ roof }: { roof: RoofShape }) {
  const place = useLevelPlace(roof.levelId)
  const hidden = useIsHidden('roof', roof)
  const plan = useUI((s) => s.cameraMode === 'plan')
  const measuring = useUI((s) => s.tool === 'measure' || s.tool === 'paint')
  const doc = useView((v) => v)
  const beams = useMemo(() => beamsOf(doc, roof), [doc, roof])
  const material = useMemo(() => (roof.beams ? surfaceMaterial('trim', roof.beams.finish) : null), [roof.beams])
  const shown = place.relation !== 'above' && !hidden && !plan && beams.length > 0 && material !== null
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const matrix = new Matrix4()
    beams.forEach((beam, i) => {
      matrix.fromArray(beamMatrix(beam))
      mesh.setMatrixAt(i, matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    // What is out of the picture, and what lies over an outlined object (highlight/outlineOver.ts), go by this.
    mesh.computeBoundingSphere()
    // `shown`: a mesh that comes back into the picture is a new one, its places not written yet.
  }, [beams, shown])
  if (!shown) return null
  return (
    <instancedMesh
      key={beams.length}
      ref={ref}
      args={[UNIT_BOX, material, beams.length]}
      castShadow
      receiveShadow
      raycast={measuring ? Mesh.prototype.raycast : noRaycast}
    />
  )
}

export function RoofBeams() {
  const roofs = useView((v) => v.roofs)
  return Object.values(roofs).map((roof) => (roof.beams ? <RoofBeamSet key={roof.id} roof={roof} /> : null))
}
