// The saved shapes. A solid is drawn in its finish; a cut draws nothing in normal use and shows as a faint
// ghost while it is selected or the shape tool is out (SPEC v10 Q10). Under the select tool a click selects one;
// under other tools they neither react nor block. Levels above the active one are hidden; those below answer
// the select tool only, as columns do.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { BufferAttribute, EdgesGeometry, LineBasicMaterial, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useLevelPlace } from '../../core/levels'
import { pickData } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { FreeShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { metricUVs } from '../finishes/uv'
import { refParams } from '../../scene/refMode'
import { wallMaterial } from '../walls/materials'
import { useCutFailed } from './cut/cutStore'
import { shapeCutKey } from './cut/targets'
import { CUT_FAILED_EDGE, useCutGeometry } from './cut/useCut'
import { shapeLocalGeometry, shapePose } from './geometry'

const CLICK_SLOP_PX = 4
const noRaycast = () => null
/** faces meeting at more than this show a hard edge; a round shape's facets shade smooth */
const CREASE_ANGLE = Math.PI / 6
/** a cut's ghost outlines only its real edges, not a curve's facets */
const GHOST_EDGE_ANGLE_DEG = 20
const ghostMaterial = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.15, depthWrite: false })
const ghostEdgeMaterial = new LineBasicMaterial({ color: '#ffffff' })

/** The local solid as drawn: hard edges kept, a texture laid in metres. */
function displayGeometry(solid: BufferGeometry): BufferGeometry {
  const drawn = toCreasedNormals(solid, CREASE_ANGLE)
  drawn.setAttribute('uv', new BufferAttribute(new Float32Array(drawn.getAttribute('position').count * 2), 2))
  return metricUVs(drawn)
}

function ShapeMesh({ shape }: { shape: FreeShape }) {
  const place = useLevelPlace(shape.levelId)
  // An attached shape follows its wall, and every shape its level's base: the pose is read from the whole doc.
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected.some((one) => one.kind === 'shape' && one.id === shape.id))
  const tool = useUI((s) => s.tool)
  const viewing = useUI((s) => s.viewing !== null)
  const selecting = tool === 'select' && place.relation !== 'above'

  const pose = useMemo(() => shapePose(doc, shape), [doc, shape])
  // The memo below keeps `shape` the same object until its content changes, so the solid is built once per change.
  const solid = useMemo(() => shapeLocalGeometry(shape), [shape])
  const drawn = useMemo(() => displayGeometry(solid), [solid])
  const edges = useMemo(() => (shape.mode === 'cut' ? new EdgesGeometry(solid, GHOST_EDGE_ANGLE_DEG) : null), [solid, shape.mode])
  useEffect(() => () => solid.dispose(), [solid])
  useEffect(() => () => drawn.dispose(), [drawn])
  useEffect(() => () => edges?.dispose(), [edges])
  const carved = useCutGeometry(shapeCutKey(shape), drawn, pose)
  const failed = useCutFailed(shape.id)

  const cut = shape.mode === 'cut'
  // View mode and reference pictures never show a cut (SPEC v10 Q10).
  const ghostShown = cut && (selected || tool === 'shape') && !viewing && !refParams()
  if (place.relation === 'above' || (cut && !ghostShown)) return null

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'shape', id: shape.id })
  }
  return (
    <group matrix={pose} matrixAutoUpdate={false}>
      <mesh
        geometry={carved}
        material={cut ? ghostMaterial : wallMaterial(shape.finish)}
        castShadow={!cut}
        receiveShadow={!cut}
        // Mesh.prototype.raycast is the default; the no-op keeps the shape out of other tools' picks.
        raycast={selecting ? Mesh.prototype.raycast : noRaycast}
        userData={pickData({ selection: { kind: 'shape', id: shape.id } })}
        onClick={selecting ? select : undefined}
      />
      {edges ? <lineSegments geometry={edges} material={failed ? CUT_FAILED_EDGE : ghostEdgeMaterial} raycast={noRaycast} /> : null}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoShapeMesh = memo(ShapeMesh, (before, after) => JSON.stringify(before.shape) === JSON.stringify(after.shape))

export function ShapeMeshes() {
  const shapes = useHouse((s) => s.doc.shapes)
  return Object.values(shapes).map((shape) => <MemoShapeMesh key={shape.id} shape={shape} />)
}
