// The selected floor's height arrow (SPEC v7 Q2): up, at the centre of its top. A floor at 0 shows it too: that is
// how one is raised into a platform. While held, the platform shows as a ghost; one commit on release.
import { useEffect, useMemo, useState } from 'react'
import { ExtrudeGeometry, Shape, Vector2 } from 'three'
import { COLOR_POP, FLOOR_Y, GROUND_LEVEL_ID, PLATFORM_HEIGHT_MAX, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { formatMetres } from '../walls/label'
import { editFloorHeight, floorCentre } from './floorEdit'
import { floorOutline } from './floorOutline'

const GHOST_OPACITY = 0.35
const noRaycast = () => null

/** The platform this high over the level floor, as a translucent solid. */
function Ghost({ floor, height }: { floor: FloorShape; height: number }) {
  const geometry = useMemo(() => {
    // A shape lies in x, y; turned flat (x, y, z) -> (x, z, -y), so its y is minus the floor's z.
    const shape = new Shape(floorOutline(floor).map(({ x, z }) => new Vector2(x, -z)))
    const solid = new ExtrudeGeometry(shape, { depth: Math.max(height, 1e-3), bevelEnabled: false })
    solid.rotateX(-Math.PI / 2)
    return solid
  }, [floor, height])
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
  // v13: a drawn floor on the ground may sink below it (rule 16); elsewhere it stays on or above the level floor.
  const min = floor.levelId === GROUND_LEVEL_ID ? -SUNKEN_DEPTH_MAX : 0
  if (relation !== 'active') return null
  return (
    <>
      {/* The arrow's own position is in world metres; only the ghost is measured from the level floor. */}
      {draft !== null ? (
        // A sunken ghost hangs below the level floor, from its draft down to the level floor.
        <group position-y={base + Math.min(draft, 0)}>
          <Ghost floor={floor} height={Math.abs(draft)} />
        </group>
      ) : null}
      <ArrowHandle
        name="height"
        at={{ x: centre.x, y: base + (height === 0 ? FLOOR_Y : height), z: centre.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        value={floor.height}
        rule={{ min, max: PLATFORM_HEIGHT_MAX, ...METRE_STEPS }}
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
  // v48 (SPEC v48 rule 6): a linked follower's height is its pair's: no arrow.
  return floor && floor.follower === undefined ? <Arrow key={floor.id} floor={floor} /> : null
}
