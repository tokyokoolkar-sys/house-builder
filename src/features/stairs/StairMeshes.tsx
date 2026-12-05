// The saved stairs. Under the select tool a click selects one and a press on a selected one moves it;
// under other tools they neither react nor block, so whatever is behind gets the event.
import { Edges } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useMemo } from 'react'
import { Mesh, Plane, Shape, Vector3 } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, STAIR_TREAD } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { stairDirection, stairLength, stairRise, stairRisers } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { beginStairDrag, CLICK_SLOP_PX, dragStairTo, endStairDrag, pastClickSlop, useStairDrag } from './stairDrag'
import { stairProblem } from './stairRules'

const TREAD_THICKNESS = 0.04
const STRINGER_WIDTH = 0.05
const STRINGER_DEPTH = 0.25
/** the middle of the oak floor texture's boards */
const OAK = '#be9060'
/** as the columns' steel */
const STEEL = '#6e757d'
const GHOST_OPACITY = 0.45
// One object for every render: R3F rebuilds a geometry whenever any of its args is a new one.
const RAIL_EXTRUDE = { depth: STRINGER_WIDTH, bevelEnabled: false }
const noRaycast = () => null

/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

type StairLook = 'solid' | 'ghost' | 'invalid'

function StairMaterial({ look, color, metalness, roughness }: { look: StairLook; color: string; metalness: number; roughness: number }) {
  // Keyed: three.js does not recompile a material that turns transparent after its first frame.
  return look === 'solid' ? (
    <meshStandardMaterial key="solid" color={color} metalness={metalness} roughness={roughness} />
  ) : (
    <meshStandardMaterial
      key="ghost"
      color={look === 'invalid' ? COLOR_INVALID : COLOR_POP}
      transparent
      opacity={look === 'invalid' ? INVALID_OPACITY : GHOST_OPACITY}
      depthWrite={false}
    />
  )
}

/** A side rail's profile, in (along, up): its top runs from the foot to the head, cut off flat at the floor. */
function stringerShape(length: number, height: number): Shape {
  const slope = height / length
  // The depth is measured square to the rail; this is the same depth measured straight down.
  const drop = STRINGER_DEPTH * Math.hypot(1, slope)
  const shape = new Shape()
  shape.moveTo(0, 0)
  shape.lineTo(drop / slope, 0)
  shape.lineTo(length, height - drop)
  shape.lineTo(length, height)
  shape.closePath()
  return shape
}

interface StairPartsProps {
  stair: Pick<Stair, 'at' | 'dir' | 'width'>
  /** the metres it climbs: its level's height */
  height: number
  /** the level's floor */
  base: number
  look: StairLook
  selected?: boolean
  /** whether the treads and rails can be picked */
  pickable?: boolean
  onClick?: (event: ThreeEvent<MouseEvent>) => void
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove?: (event: ThreeEvent<PointerEvent>) => void
}

/** The open-riser stair itself, shared by the saved stairs and the ghost. Local +x climbs. */
export function StairParts({ stair, height, base, look, selected, pickable, ...handlers }: StairPartsProps) {
  const along = stairDirection(stair.dir)
  const length = stairLength(height)
  const rise = stairRise(height)
  const rails = useMemo(() => stringerShape(length, height), [length, height])
  // Mesh.prototype.raycast is the default; the no-op keeps the stair out of other tools' picks.
  const raycast = pickable ? Mesh.prototype.raycast : noRaycast
  const solid = look === 'solid'
  const outline = selected ? <Edges color={COLOR_POP} lineWidth={2} raycast={noRaycast} /> : null

  return (
    <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
      {/* One tread fewer than risers: the last step up is onto the floor above. */}
      {Array.from({ length: stairRisers(height) - 1 }, (_, k) => (
        <mesh
          key={k}
          position={[(k + 0.5) * STAIR_TREAD, (k + 1) * rise - TREAD_THICKNESS / 2, 0]}
          castShadow={solid}
          receiveShadow={solid}
          raycast={raycast}
        >
          <boxGeometry args={[STAIR_TREAD, TREAD_THICKNESS, stair.width - 2 * STRINGER_WIDTH]} />
          <StairMaterial look={look} color={OAK} metalness={0} roughness={0.9} />
          {outline}
        </mesh>
      ))}
      {[-stair.width / 2, stair.width / 2 - STRINGER_WIDTH].map((z, side) => (
        <mesh key={side} position={[0, 0, z]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <extrudeGeometry args={[rails, RAIL_EXTRUDE]} />
          <StairMaterial look={look} color={STEEL} metalness={0.1} roughness={0.45} />
          {outline}
        </mesh>
      ))}
    </group>
  )
}

function StairMesh({ stair }: { stair: Stair }) {
  // While the stair is dragged, it is drawn where the drag has it.
  const drawn = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag.stair : stair))
  const invalid = useHouse((s) => drawn !== stair && stairProblem(s.doc, drawn) !== null)
  const { base, height, relation } = useLevelPlace(stair.levelId)
  const selected = useUI((s) => s.selection?.kind === 'stair' && s.selection.id === stair.id)
  const selecting = useUI((s) => s.tool === 'select')
  if (relation === 'above') return null
  const live = selecting && relation === 'active'

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'stair', id: stair.id })
  }
  // Only a selected stair moves. A press on an unselected one selects it on click.
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0 || !selected) return
    event.stopPropagation()
    beginStairDrag(stair, event)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useStairDrag.getState()
    // Checked before stopPropagation: another drag passing over this stair must reach its own object.
    if (!drag || drag.stair.id !== stair.id) return
    event.stopPropagation()
    // The button is no longer down, so the release went unseen: give the drag up, commit nothing.
    if (!(event.buttons & 1)) return endStairDrag(false)
    if (!pastClickSlop(drag, event)) return
    gripPlane.constant = -drag.grip.y
    if (event.ray.intersectPlane(gripPlane, hit)) dragStairTo({ x: hit.x, z: hit.z })
  }

  return (
    <StairParts
      stair={drawn}
      height={height}
      base={base}
      look={invalid ? 'invalid' : 'solid'}
      selected={selected && relation === 'active'}
      pickable={live}
      onClick={live ? select : undefined}
      onPointerDown={live ? press : undefined}
      onPointerMove={live ? move : undefined}
    />
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoStairMesh = memo(StairMesh, (before, after) => JSON.stringify(before.stair) === JSON.stringify(after.stair))

export function StairMeshes() {
  const stairs = useHouse((s) => s.doc.stairs)
  return Object.values(stairs).map((stair) => <MemoStairMesh key={stair.id} stair={stair} />)
}
