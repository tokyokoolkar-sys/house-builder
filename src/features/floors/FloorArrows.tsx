// The selected floor's height arrow (SPEC v7 Q2): up, at the centre of its top. A floor at 0 shows it too: that is
// how one is raised into a platform. While held, the platform shows as a ghost; one commit on release.
import { useEffect, useMemo, useState } from 'react'
import { ExtrudeGeometry, Shape, Vector2 } from 'three'
import { COLOR_POP, FLOOR_Y, PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { formatMetres } from '../walls/label'
import { editFloorHeight, floorCentre } from './floorEdit'

const GHOST_OPACITY = 0.35
const noRaycast = () => null

/** The platform this high over the level floor, as a translucent solid. */
function Ghost({ floor, height }: { floor: FloorShape; height: number }) {
  const geometry = useMemo(() => {
    // A shape lies in x, y; turned flat (x, y, z) -> (x, z, -y), so its y is minus the floor's z.
    const shape = new Shape(floor.nodes.map(({ x, z }) => new Vector2(x, -z)))
    const solid = new ExtrudeGeometry(shape, { depth: Math.max(height, 1e-3), bevelEnabled: false })
    solid.rotateX(-Math.PI / 2)
    return solid
  }, [floor.nodes, height])
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <mesh geometry={geometry} renderOrder={9} raycast={noRaycast}>
      <meshBasicMaterial color={COLOR_POP} transparent opacity={GHOST_OPACITY} depthWrite={false} />
    </mesh>
  )
}

function Arrow({ floor }: { floor: FloorShape }) {
  const { base, relation } = useLevelPlace(floor.levelId)
  const [draft, setDraft] = useState<number | null>(null)
  const height = draft ?? floor.height
  const centre = floorCentre(floor)
  if (relation !== 'active') return null
  return (
    <>
      {/* The arrow's own position is in world metres; only the ghost is measured from the level floor. */}
      {draft !== null ? (
        <group position-y={base}>
          <Ghost floor={floor} height={draft} />
        </group>
      ) : null}
      <ArrowHandle
        name="height"
        at={{ x: centre.x, y: base + (height === 0 ? FLOOR_Y : height), z: centre.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        value={floor.height}
        rule={{ min: 0, max: PLATFORM_HEIGHT_MAX, ...METRE_STEPS }}
        format={formatMetres}
        onDrag={(value) => void setDraft(value)}
        onEnd={(value) => {
          setDraft(null)
          if (value !== null) editFloorHeight(floor.id, value)
        }}
        label="Change floor height"
      />
    </>
  )
}

/** Under the select tool and out of edit mode only (SPEC v9 Q4); keyed, so a drag never carries over to another floor. */
export function FloorArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'floor' ? s.selection.id : null))
  const floor = useHouse((s) => (id === null ? undefined : s.doc.floors[id]))
  return floor ? <Arrow key={floor.id} floor={floor} /> : null
}
