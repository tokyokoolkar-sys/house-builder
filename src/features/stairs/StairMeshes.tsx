// The saved stairs. Under the select tool a click selects one and a press on a selected one moves it;
// under other tools they neither react nor block, so whatever is behind gets the event.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { BoxGeometry, Mesh, Plane, Shape, Vector2, Vector3, type MeshStandardMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairDirection } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { Stair, StairFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { beginStairDrag, CLICK_SLOP_PX, dragStairTo, endStairDrag, pastClickSlop, useStairDrag } from './stairDrag'
import { stringerProfile, treadSpans } from './stairGeometry'
import { stairProblem } from './stairRules'
import { pickData } from '../../core/pick'
import { eventSnapRadius } from '../snapping'

const TREAD_THICKNESS = 0.04
const STRINGER_WIDTH = 0.05
const GHOST_OPACITY = 0.45
// One object for every render: R3F rebuilds a geometry whenever any of its args is a new one.
const RAIL_EXTRUDE = { depth: STRINGER_WIDTH, bevelEnabled: false }
const noRaycast = () => null

/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

type StairLook = 'solid' | 'ghost' | 'invalid'

/** Treads and stringers in a stair's finish: wooden treads sit on steel stringers, concrete and metal are all one. */
function stairMaterials({ kind, color }: StairFinish): { tread: MeshStandardMaterial; stringer: MeshStandardMaterial } {
  const tread = surfaceMaterial('stair', { kind, color })
  return { tread, stringer: kind === 'wood' ? surfaceMaterial('trim', DEFAULT_FINISH.steel()) : tread }
}

function StairMaterial({ look, material }: { look: StairLook; material: MeshStandardMaterial }) {
  // Keyed: three.js does not recompile a material that turns transparent after its first frame.
  return look === 'solid' ? (
    <primitive key="solid" object={material} attach="material" />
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

/** A tread, its texture laid in metres. */
function TreadGeometry({ size }: { size: [number, number, number] }) {
  const [x, y, z] = size
  const geometry = useMemo(() => metricUVs(new BoxGeometry(x, y, z)), [x, y, z])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={geometry} attach="geometry" />
}

interface StairPartsProps {
  /** its finish; a new stair's default when left out */
  stair: Pick<Stair, 'at' | 'dir' | 'width'> & Partial<Pick<Stair, 'finish'>>
  /** the metres it climbs: stairClimb of its level */
  height: number
  /** the level's floor */
  base: number
  look: StairLook
  /** whether the treads and rails can be picked */
  pickable?: boolean
  onClick?: (event: ThreeEvent<MouseEvent>) => void
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove?: (event: ThreeEvent<PointerEvent>) => void
  /** a saved stair's pick tag (SPEC v8); ghosts have none */
  userData?: Record<string, unknown>
}

/** The open-riser stair itself, shared by the saved stairs and the ghost. Local +x climbs. */
export function StairParts({ stair, height, base, look, pickable, ...handlers }: StairPartsProps) {
  const along = stairDirection(stair.dir)
  const rails = useMemo(() => new Shape(stringerProfile(height).map((p) => new Vector2(p.along, p.up))), [height])
  // Mesh.prototype.raycast is the default; the no-op keeps the stair out of other tools' picks.
  const raycast = pickable ? Mesh.prototype.raycast : noRaycast
  const solid = look === 'solid'
  const { tread, stringer } = stairMaterials(stair.finish ?? DEFAULT_FINISH.stair())

  return (
    <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
      {treadSpans(height).map(({ from, to, top }) => (
        <mesh
          key={from}
          position={[(from + to) / 2, top - TREAD_THICKNESS / 2, 0]}
          castShadow={solid}
          receiveShadow={solid}
          raycast={raycast}
        >
          <TreadGeometry size={[to - from, TREAD_THICKNESS, stair.width - 2 * STRINGER_WIDTH]} />
          <StairMaterial look={look} material={tread} />
        </mesh>
      ))}
      {[-stair.width / 2, stair.width / 2 - STRINGER_WIDTH].map((z, side) => (
        <mesh key={side} position={[0, 0, z]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <extrudeGeometry args={[rails, RAIL_EXTRUDE]} />
          <StairMaterial look={look} material={stringer} />
        </mesh>
      ))}
    </group>
  )
}

function StairMesh({ stair }: { stair: Stair }) {
  // While the stair is dragged, it is drawn where the drag has it.
  const drawn = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag.stair : stair))
  // A gap too narrow for the stair refuses the move (SPEC v11 rule 5): it shows red before the release says so.
  const refused = useStairDrag((s) => s.drag?.stair.id === stair.id && s.drag.refused === true)
  const invalid = useHouse((s) => drawn !== stair && (refused || stairProblem(s.doc, drawn) !== null))
  const { base, climb: height, relation } = useLevelPlace(stair.levelId)
  const selected = useUI((s) => s.selection?.kind === 'stair' && s.selection.id === stair.id)
  const selecting = useUI((s) => s.tool === 'select')
  const painting = useUI((s) => s.tool === 'paint')
  if (relation === 'above') return null
  // Any shown stair answers the select tool and the brush, whatever the active level.
  const live = selecting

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
    if (!event.ray.intersectPlane(gripPlane, hit)) return
    const at = { x: hit.x, z: hit.z }
    // SPEC v11 rule 5: the moved stair fits the gap it lands in, unless Ctrl or the switch says no.
    dragStairTo(at, { radius: eventSnapRadius(event, at, drag.grip.y), ctrlKey: event.nativeEvent.ctrlKey })
  }

  return (
    <StairParts
      stair={drawn}
      height={height}
      base={base}
      look={invalid ? 'invalid' : 'solid'}
      pickable={live || painting}
      userData={pickData({ selection: { kind: 'stair', id: stair.id }, part: 'body' })}
      onClick={live ? select : undefined}
      onPointerDown={live ? press : undefined}
      onPointerMove={live ? move : undefined}
    />
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoStairMesh = memo(StairMesh, (before, after) => JSON.stringify(before.stair) === JSON.stringify(after.stair))

export function StairMeshes() {
  const stairs = useView((v) => v.stairs)
  return Object.values(stairs).map((stair) => <MemoStairMesh key={stair.id} stair={stair} />)
}
