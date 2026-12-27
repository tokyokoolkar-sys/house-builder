// v55 (SPEC v55 rules 15, 19 and 20): a style's parts as meshes, in whatever frame they were laid out in. The wood is the
// brush's 'body', the frame its 'frame'; the glass, its edges and the steel that holds it take no paint.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { InstancedMesh, Mesh, MeshStandardMaterial, type Material } from 'three'
import { COLOR_INVALID, DEFAULT_GLASS, INVALID_OPACITY } from '../../core/constants'
import { useLook } from '../../core/look'
import { pickData } from '../../core/pick'
import type { Glass, Selection } from '../../core/types'
import { UNTRACED } from '../../scene/gi/giSource'
import { onePaneUnit, unitUserData } from '../../scene/gi/glass/unitData'
import { surfaceMaterial } from '../finishes/materials'
import { siteGlass } from '../glass/glassMaterial'
import { partEnds, useNearby } from '../railings/nearby'
import { seeThrough, type Drawn } from './ghost'
import { partMeshes, type PartMesh } from './partGeometry'
import type { Part, Stuff } from './parts'

/** the window's glass of the Classic look (voids/RailingMeshes) */
const CLASSIC_GLASS = new MeshStandardMaterial({ color: '#cfe6ef', roughness: 0.85, transparent: true, opacity: 0.35, depthWrite: false })
/** clamps and brackets: light brushed steel in every style and colour. Hardly any metal: a room mirrors too little, and more of it stood there navy blue. */
const STEEL = { finish: { kind: 'metal', color: '#d8d5cf' }, look: { surface: [0.4, 0.1] as [number, number] } } as const
/**
 * A pane's cut edges: lighter than a dark floor, a little darker and greener than a white wall. As good as solid, but like the
 * glass not in the depth: the soft darkening reads that at half size, met so thin a line at every other step of it, and made
 * dashes of two side by side.
 */
const EDGE = { finish: { kind: 'painted', color: '#b4ccc0' }, look: { surface: [0.4, 0] as [number, number], plain: true, doubleSided: true, opacity: 0.99 } } as const
const noRaycast = () => null

interface StylePartsProps {
  /** compared by identity: memoise it on what it was laid out from */
  parts: readonly Part[]
  /** those of them that are a railing or a handrail, which a click may just miss; all when left out */
  rails?: readonly Part[]
  /** in its colour, see-through where `look` is a ghost's */
  wood: MeshStandardMaterial
  frame: MeshStandardMaterial
  glass?: Glass
  /** whose they are, the start of the panes' keys */
  owner: string
  /** the object, where no group round them says it */
  selection?: Selection
  pickable: boolean
  look?: Drawn
}

/** Raised by `at`'s matrices, or the one geometry as it is. */
function PartMeshView({ mesh, material, owner, selection, pickable, solid }: { mesh: PartMesh; material: Material; owner: string; selection?: Selection; pickable: boolean; solid: boolean }) {
  const ref = useRef<InstancedMesh>(null)
  const { at, of, pane, thin, key } = mesh
  useLayoutEffect(() => {
    const instanced = ref.current
    if (!instanced || !at) return
    at.forEach((matrix, i) => instanced.setMatrixAt(i, matrix))
    instanced.instanceMatrix.needsUpdate = true
    instanced.computeBoundingSphere()
  }, [at])
  const kind = selection?.kind
  const id = selection?.id
  const userData = useMemo(() => {
    const part = of === 'wood' ? { part: 'body' as const } : of === 'frame' ? { part: 'frame' as const } : { parts: [null] }
    return {
      ...pickData(kind && id ? { selection: { kind, id } as Selection, ...part } : part),
      // What is only under the pointer yet lights nothing: the bounced light would be worked out anew with every move.
      ...(thin || !solid ? { [UNTRACED]: true } : {}),
      ...(pane && solid ? unitUserData(onePaneUnit(`${owner}:${key}`, pane)) : {}),
    }
  }, [of, thin, pane, owner, key, kind, id, solid])
  const shared = { userData, castShadow: solid && of !== 'glass' && of !== 'edge', receiveShadow: solid }
  // The material is a property, not one of the args: with new args the mesh is made anew, and a stair painted another colour
  // lost its bars, whose places are only set with new parts.
  if (at)
    return <instancedMesh ref={ref} args={[mesh.geometry, undefined, at.length]} material={material} raycast={pickable ? InstancedMesh.prototype.raycast : noRaycast} {...shared} />
  return <mesh geometry={mesh.geometry} material={material} raycast={pickable ? Mesh.prototype.raycast : noRaycast} {...shared} />
}

/** What cannot stand. */
const INVALID = new MeshStandardMaterial({ color: COLOR_INVALID, transparent: true, opacity: INVALID_OPACITY, depthWrite: false })

export function StyleParts({ parts, rails = parts, wood, frame, glass, owner, selection, pickable, look = 'solid' }: StylePartsProps) {
  const meshes = useMemo(() => partMeshes(parts), [parts])
  useLayoutEffect(() => () => meshes.forEach(({ geometry }) => geometry.dispose()), [meshes])
  const drawn = useLook()
  const nearby = useNearby(useMemo(() => (pickable ? () => partEnds(rails) : null), [pickable, rails]))
  const solid = look === 'solid'
  const materials: Record<Stuff, Material> = {
    wood,
    frame,
    glass: solid ? siteGlass(CLASSIC_GLASS, glass ?? DEFAULT_GLASS, drawn) : CLASSIC_GLASS,
    edge: surfaceMaterial('trim', EDGE.finish, EDGE.look),
    steel: surfaceMaterial('trim', STEEL.finish, { ...STEEL.look, ...seeThrough(look) }),
  }
  return (
    <group ref={nearby}>
      {meshes.map((mesh) => (
        // Keyed by the look too: three.js does not recompile a material that turns transparent after its first frame.
        <PartMeshView
          key={`${look}:${mesh.key}`}
          mesh={mesh}
          material={look === 'invalid' ? INVALID : materials[mesh.of]}
          owner={owner}
          selection={selection}
          pickable={pickable}
          solid={solid}
        />
      ))}
    </group>
  )
}
