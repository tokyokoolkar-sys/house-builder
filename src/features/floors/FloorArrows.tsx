// The selected floor's height arrow (SPEC v7 Q2): up, at the centre of its top. A floor at 0 shows it too: that is
// how one is raised into a platform. While held, the platform shows as a ghost; one commit on release.
import { useEffect, useMemo, useState } from 'react'
import { ExtrudeGeometry, Shape, Vector2 } from 'three'
import { COLOR_POP, FLOOR_Y, GROUND_LEVEL_ID, PLATFORM_HEIGHT_MAX, SUNKEN_DEPTH_MAX } from '../../core/constants'
import { levelBase, useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { FloorShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { useAnyUnhandled } from '../../core/visibility'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { commonReach, tidied, useHandled } from '../../scene/handled'
import { sizeText } from '../../scene/typedSize'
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

/** How far each may go: only the ground takes a sunken floor (v13 rule 16). */
const limits = ({ levelId }: FloorShape) => ({ min: levelId === GROUND_LEVEL_ID ? -SUNKEN_DEPTH_MAX : 0, max: PLATFORM_HEIGHT_MAX })

/** It stands on the last; pulled, all of them go by as much, and a typed height is given to each (SPEC v57 rule 26). */
function Arrow({ floors }: { floors: readonly FloorShape[] }) {
  const floor = floors[floors.length - 1]
  const { base, relation } = useLevelPlace(floor.levelId)
  const doc = useHouse((s) => s.doc)
  // By how much they are pulled while the arrow is held.
  const [pulled, setPulled] = useState<number | null>(null)
  const height = tidied(floor.height + (pulled ?? 0))
  const centre = floorCentre(floor)
  // v57: one of a storey below the one in view keeps its handles, as a wall does.
  if (relation === 'above') return null
  const ids = floors.map(({ id }) => id)
  const own = limits(floor)
  return (
    <>
      {pulled !== null
        ? floors.map((one) => {
            const to = tidied(one.height + pulled)
            return (
              // The arrow's own position is in world metres; only the ghost is measured from its storey's floor. A sunken one hangs below that.
              <group key={one.id} position-y={levelBase(doc, one.levelId) + Math.min(to, 0)}>
                <Ghost floor={one} height={Math.abs(to)} />
              </group>
            )
          })
        : null}
      <ArrowHandle
        name="height"
        at={{ x: centre.x, y: base + (height === 0 ? FLOOR_Y : height), z: centre.z }}
        direction={{ x: 0, y: 1, z: 0 }}
        value={floor.height}
        rule={{ ...commonReach(floors.map((one) => ({ value: one.height, ...limits(one) }))), ...METRE_STEPS }}
        format={sizeText}
        number={floors.length > 1 ? { rule: { ...own, step: METRE_STEPS.fineStep }, several: true, onType: (to) => editFloorHeight(ids, to) } : undefined}
        onDrag={(value) => void setPulled(tidied(value - floor.height))}
        onEnd={(value) => {
          setPulled(null)
          if (value !== null) editFloorHeight(ids, (before) => tidied(before + value - floor.height))
        }}
        label="Change floor height"
      />
    </>
  )
}

/** Under the select tool; while Points is lit those show instead, which of several there are none. Keyed, so a drag never carries over to another floor. */
export function FloorArrows() {
  const ids = useHandled('floor')
  const editing = useUI((s) => s.editing)
  const stored = useHouse((s) => s.doc.floors)
  const floors = useMemo(() => ids.flatMap((id) => stored[id] ?? []), [ids, stored])
  // Hidden, locked, or (v48, SPEC v48 rule 6) as high as its source says.
  const unhandled = useAnyUnhandled('floor', floors)
  if (floors.length === 0 || unhandled || (editing && floors.length === 1)) return null
  return <Arrow key={floors[floors.length - 1].id} floors={floors} />
}
