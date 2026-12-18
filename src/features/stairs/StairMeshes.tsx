// The saved stairs. Under the select tool a click selects one and a press on a selected one moves it;
// under other tools they neither react nor block, so whatever is behind gets the event.
import type { ThreeEvent } from '@react-three/fiber'
import { Fragment, memo, useEffect, useMemo } from 'react'
import { BoxGeometry, ExtrudeGeometry, Mesh, Plane, Quaternion, Shape, Vector2, Vector3, type MeshStandardMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, STAIR_SPIRAL_STEP } from '../../core/constants'
import { bottomOf, levelIndex, stairRise, useLevelPlace } from '../../core/levels'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairDirection, stairPlan, type StairFlight, type StairLanding, type StairSpiral } from '../../core/stairs'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { Id, Stair, StairFinish } from '../../core/types'
import { virtualOf } from '../../core/virtual'
import { StairRailing } from '../voids/RailingMeshes'
import { useUI } from '../../core/ui'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { beginStairDrag, dragStairTo, endStairDrag, pastClickSlop, useStairDrag } from './stairDrag'
import { LANDING_DEPTH, TREAD_THICKNESS, flightProfile, flightTreads } from './stairGeometry'
import { HANDRAIL_POST, HANDRAIL_SECTION, stairRails, type RailPoint, type StairRail } from './handrails'
import { HANDRAIL_HEIGHT } from '../../core/constants'
import { stairProblem } from './stairRules'
import { reachesAbove } from './landing'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { eventSnapRadius } from '../snapping'
import { clickSlop } from '../../core/pointer'

const STRINGER_WIDTH = 0.05
const GHOST_OPACITY = 0.45
// One object for every render: R3F rebuilds a geometry whenever any of its args is a new one.
const RAIL_EXTRUDE = { depth: STRINGER_WIDTH, bevelEnabled: false }
const noRaycast = () => null

/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

type StairLook = 'solid' | 'ghost' | 'invalid'

/**
 * Treads and stringers in a stair's finish: wooden treads sit on steel stringers, concrete and metal are all one. v40:
 * the treads wear the finish whole, texture and all.
 */
function stairMaterials(finish: StairFinish): { tread: MeshStandardMaterial; stringer: MeshStandardMaterial } {
  const tread = surfaceMaterial('stair', finish)
  return { tread, stringer: finish.kind === 'wood' ? surfaceMaterial('trim', DEFAULT_FINISH.steel()) : tread }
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
  stair: Pick<Stair, 'at' | 'dir' | 'width'> & Partial<Pick<Stair, 'finish' | 'kind' | 'turn' | 'split' | 'handrail' | 'going'>>
  /** the metres it climbs from its bottom: stairRise (v13) */
  height: number
  /** where its bottom stands: the level's floor, plus the stair's bottom on a platform */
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

interface PieceProps {
  look: StairLook
  raycast: Mesh['raycast']
  tread: MeshStandardMaterial
  stringer: MeshStandardMaterial
}

/** A handrail's straight piece between two of its points, and a post at each point; in the stair's own frame. */
function RailSegment({ a, b, look, raycast, material }: { a: RailPoint; b: RailPoint; look: StairLook; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const dir = new Vector3(b.f - a.f, b.y - a.y, b.s - a.s)
  const length = dir.length()
  if (length < 1e-6) return null
  const turn = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir.normalize())
  const solid = look === 'solid'
  return (
    <mesh position={[(a.f + b.f) / 2, (a.y + b.y) / 2, (a.s + b.s) / 2]} quaternion={turn} castShadow={solid} receiveShadow={solid} raycast={raycast}>
      <TreadGeometry size={[length, HANDRAIL_SECTION, HANDRAIL_SECTION]} />
      <StairMaterial look={look} material={material} />
    </mesh>
  )
}

/** One handrail (SPEC v15 rule 10): its pieces along the stair and a post at each point, from the tread up to the rail. */
function StairRailMesh({ rail, look, raycast, material }: { rail: StairRail; look: StairLook; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const solid = look === 'solid'
  return (
    <>
      {rail.points.slice(1).map((p, i) => (
        <RailSegment key={i} a={rail.points[i]} b={p} look={look} raycast={raycast} material={material} />
      ))}
      {rail.points.map((p, i) => (
        <mesh key={'post' + i} position={[p.f, p.y - HANDRAIL_HEIGHT / 2, p.s]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <TreadGeometry size={[HANDRAIL_POST, HANDRAIL_HEIGHT, HANDRAIL_POST]} />
          <StairMaterial look={look} material={material} />
        </mesh>
      ))}
    </>
  )
}

/** One straight run of open-riser steps with a rail each side. Local +x climbs from its foot. */
function FlightParts({ flight, width, ...piece }: PieceProps & { flight: StairFlight; width: number }) {
  const { look, raycast, tread, stringer } = piece
  const climb = flight.top - flight.bottom
  const rails = useMemo(() => new Shape(flightProfile(flight.risers, climb, flight.going).map((p) => new Vector2(p.along, p.up))), [flight.risers, climb, flight.going])
  const solid = look === 'solid'
  return (
    <group position={[flight.at.f, 0, flight.at.s]} rotation-y={Math.atan2(-flight.along.s, flight.along.f)}>
      {flightTreads(flight).map(({ from, to, top }) => (
        <mesh key={from} position={[(from + to) / 2, top - TREAD_THICKNESS / 2, 0]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <TreadGeometry size={[to - from, TREAD_THICKNESS, width - 2 * STRINGER_WIDTH]} />
          <StairMaterial look={look} material={tread} />
        </mesh>
      ))}
      {[-width / 2, width / 2 - STRINGER_WIDTH].map((z, side) => (
        <mesh key={side} position={[0, flight.bottom, z]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <extrudeGeometry args={[rails, RAIL_EXTRUDE]} />
          <StairMaterial look={look} material={stringer} />
        </mesh>
      ))}
    </group>
  )
}

/** An L or U's landing: a tread-thick top on a deeper block, the stringers' material. */
function LandingParts({ landing, ...piece }: PieceProps & { landing: StairLanding }) {
  const { look, raycast, tread, stringer } = piece
  const solid = look === 'solid'
  const size = [Math.abs(landing.to.f - landing.from.f), Math.abs(landing.to.s - landing.from.s)]
  const middle = [(landing.from.f + landing.to.f) / 2, (landing.from.s + landing.to.s) / 2]
  return (
    <>
      <mesh position={[middle[0], landing.top - TREAD_THICKNESS / 2, middle[1]]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
        <TreadGeometry size={[size[0], TREAD_THICKNESS, size[1]]} />
        <StairMaterial look={look} material={tread} />
      </mesh>
      <mesh
        position={[middle[0], landing.top - TREAD_THICKNESS - LANDING_DEPTH / 2, middle[1]]}
        castShadow={solid}
        receiveShadow={solid}
        raycast={raycast}
      >
        <TreadGeometry size={[size[0], LANDING_DEPTH, size[1]]} />
        <StairMaterial look={look} material={stringer} />
      </mesh>
    </>
  )
}

/** A spiral's post, full height, and its wedge treads round it. */
function SpiralParts({ spiral, height, ...piece }: PieceProps & { spiral: StairSpiral; height: number }) {
  const { look, raycast, tread, stringer } = piece
  const solid = look === 'solid'
  const wedge = useMemo(() => {
    // Laid on x and y, the middle along +x; turned flat below so y becomes -z, which the angles here allow for.
    const shape = new Shape()
    const half = STAIR_SPIRAL_STEP / 2
    shape.absarc(0, 0, spiral.radius, half, -half, true)
    shape.absarc(0, 0, spiral.post, -half, half, false)
    return metricUVs(new ExtrudeGeometry(shape, { depth: TREAD_THICKNESS, bevelEnabled: false }))
  }, [spiral.radius, spiral.post])
  useEffect(() => () => wedge.dispose(), [wedge])
  return (
    <>
      <mesh position={[0, height / 2, 0]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
        <cylinderGeometry args={[spiral.post, spiral.post, height, 24]} />
        <StairMaterial look={look} material={stringer} />
      </mesh>
      {spiral.treads.map(({ angle, top }) => (
        // A turn of -angle about y points +x at (cos angle, sin angle) in f, s.
        <group key={top} rotation-y={-angle}>
          <mesh geometry={wedge} position-y={top - TREAD_THICKNESS} rotation-x={-Math.PI / 2} castShadow={solid} receiveShadow={solid} raycast={raycast}>
            <StairMaterial look={look} material={tread} />
          </mesh>
        </group>
      ))}
    </>
  )
}

/** The stair itself, shared by the saved stairs and the ghost. Local +x climbs, +z is to the climber's right. */
export function StairParts({ stair, height, base, look, pickable, ...handlers }: StairPartsProps) {
  const along = stairDirection(stair.dir)
  // Mesh.prototype.raycast is the default; the no-op keeps the stair out of other tools' picks.
  const raycast = pickable ? Mesh.prototype.raycast : noRaycast
  const { tread, stringer } = stairMaterials(stair.finish ?? DEFAULT_FINISH.stair())
  const plan = stairPlan({ ...stair, going: stair.going }, height)
  const piece = { look, raycast, tread, stringer }

  return (
    <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
      {plan.flights.map((flight, i) => (
        <FlightParts key={i} flight={flight} width={stair.width} {...piece} />
      ))}
      {plan.landing ? <LandingParts landing={plan.landing} {...piece} /> : null}
      {plan.spiral ? <SpiralParts spiral={plan.spiral} height={height} {...piece} /> : null}
      {stairRails(stair, plan).map((rail) => (
        <StairRailMesh key={rail.side} rail={rail} look={look} raycast={raycast} material={stringer} />
      ))}
    </group>
  )
}

function StairMesh({ stair }: { stair: Stair }) {
  // While the stair is dragged, it is drawn where the drag has it.
  const drawn = useStairDrag((s) => (s.drag?.stair.id === stair.id ? s.drag.stair : stair))
  const invalid = useHouse((s) => drawn !== stair && stairProblem(s.doc, drawn) !== null)
  const { base, relation } = useLevelPlace(stair.levelId)
  // v13: its rise and bottom are its own (a platform under its foot, a climb to one under its head), not the level's.
  const height = useHouse((s) => stairRise(s.doc, drawn))
  const selected = useUI((s) => s.selection?.kind === 'stair' && s.selection.id === stair.id)
  const selecting = useUI((s) => s.tool === 'select')
  const painting = useUI((s) => s.tool === 'paint')
  // The measure tool reads its own rays against the stair (SPEC v14 rule 12); its clicks stay the select tool's.
  const measuring = useUI((s) => s.tool === 'measure')
  const hidden = useIsHidden('stair', stair)
  if (relation === 'above' || hidden) return null
  // Any shown stair answers the select tool and the brush, whatever the active level.
  const live = selecting

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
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
      base={base + bottomOf(drawn)}
      look={invalid ? 'invalid' : 'solid'}
      pickable={live || painting || measuring}
      userData={pickData({ selection: { kind: 'stair', id: stair.id }, part: 'body' })}
      onClick={live ? select : undefined}
      onPointerDown={live ? press : undefined}
      onPointerMove={live ? move : undefined}
    />
  )
}

/** v12: the railing round the stair's hole, on the level above; shown and picked as that level's things are. */
function HoleRailing({ stair, aboveId }: { stair: Stair; aboveId: Id }) {
  const { base, relation } = useLevelPlace(aboveId)
  const selecting = useUI((s) => s.tool === 'select')
  // The brush paints it, and the measure tool's rays land on it (SPEC v14 rule 12).
  const reading = useUI((s) => s.tool === 'paint' || s.tool === 'measure')
  if (relation === 'above') return null
  return (
    <group position-y={base} userData={pickData({ selection: { kind: 'stair', id: stair.id } })}>
      <StairRailing stair={stair} pickable={relation === 'active' || selecting || reading} />
    </group>
  )
}

function StairRailingMount({ stair }: { stair: Stair }) {
  const aboveId = useHouse((s) => s.doc.levels[levelIndex(s.doc, stair.levelId) + 1]?.id)
  // v13: only a stair whose top reaches the floor above cuts a hole there, so only it has a railing.
  const reaches = useHouse((s) => reachesAbove(s.doc, stair))
  // v14: a hidden stair's railing goes with it; its hole stays.
  const hidden = useIsHidden('stair', stair)
  // Repeat copies cut no hole (they are not part of slabs), so they have no railing either.
  if (!stair.railing || !aboveId || !reaches || virtualOf(stair.id) || hidden) return null
  return <HoleRailing stair={stair} aboveId={aboveId} />
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoStairMesh = memo(StairMesh, (before, after) => JSON.stringify(before.stair) === JSON.stringify(after.stair))

export function StairMeshes() {
  const stairs = useView((v) => v.stairs)
  return Object.values(stairs).map((stair) => (
    <Fragment key={stair.id}>
      <MemoStairMesh stair={stair} />
      <StairRailingMount stair={stair} />
    </Fragment>
  ))
}
