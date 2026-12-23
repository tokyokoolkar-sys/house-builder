// v53 (SPEC v53 rule 1): one thing of the street that casts a shadow. In the New look a copy of it casts, on the layer
// only the street's own shadow map is drawn from (scene/sky/streetShadow.ts): in the house's map it would have that drawn
// again, and be drawn a second time by it. Classic has one map for everything, so there it casts itself.
import type { ThreeElements } from '@react-three/fiber'
import { MeshStandardMaterial } from 'three'
import { UNTRACED } from '../../scene/gi/giSource'
import { HULL_LAYER, STREET_LAYER } from '../../scene/sky/streetShadow'

const noRaycast = () => null
/** a shadow has no colour: one plain material casts for all but the plants */
const CASTING = new MeshStandardMaterial()

type Props = Pick<ThreeElements['mesh'], 'geometry' | 'material' | 'position' | 'rotation' | 'children'> & { isNew: boolean; traced?: boolean }

/** What bounced light meets in place of the houses it stands for (scene/gi/giSource `giMeshes`); no camera draws it. */
export function StreetHull({ geometry }: Pick<Props, 'geometry'>) {
  return (
    <mesh geometry={geometry} layers={HULL_LAYER} receiveShadow raycast={noRaycast}>
      <meshStandardMaterial vertexColors roughness={0.88} />
    </mesh>
  )
}

export function StreetMesh({ isNew, traced = false, children, ...mesh }: Props) {
  return (
    <>
      <mesh {...mesh} castShadow={!isNew} receiveShadow raycast={noRaycast} userData={traced ? {} : { [UNTRACED]: true }}>
        {children}
      </mesh>
      {isNew ? <mesh {...mesh} material={mesh.material ?? CASTING} layers={STREET_LAYER} castShadow raycast={noRaycast} userData={{ [UNTRACED]: true }} /> : null}
    </>
  )
}
