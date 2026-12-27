// A stair as it is drawn, from its plan: treads, side rails, landings, a spiral's post and wedges, and its handrails. Shared by
// the saved stairs and the stair tool's ghost; picking, dragging and mounting are StairMeshes'.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, type ReactNode } from 'react'
import { BoxGeometry, ExtrudeGeometry, Mesh, Quaternion, Shape, Vector2, Vector3, type MeshStandardMaterial } from 'three'
import { COLOR_INVALID, HANDRAIL_HEIGHT, INVALID_OPACITY, STAIR_SPIRAL_STEP } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairDirection, stairPlan, type StairFlight, type StairLanding, type StairSpiral } from '../../core/stairs'
import type { Stair, StairFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { GhostOutline } from '../../scene/highlight/GhostOutline'
import { LANDING_DEPTH, TREAD_THICKNESS, flightProfile, flightTreads } from './stairGeometry'
import { HANDRAIL_POST, HANDRAIL_SECTION, stairRails, type OpenSides, type RailPoint, type StairRail } from './handrails'
import { boxEnds, useNearby, type EndBox } from '../railings/nearby'
import { seeThrough, type Drawn } from '../stairStyles/ghost'
import { stairStyleOf } from '../stairStyles/layout'
import { StyledStairParts } from '../stairStyles/StyledStair'

const STRINGER_WIDTH = 0.05
// One object for every render: R3F rebuilds a geometry whenever any of its args is a new one.
const RAIL_EXTRUDE = { depth: STRINGER_WIDTH, bevelEnabled: false }
const noRaycast = () => null

/**
 * Treads and stringers in a stair's finish: wooden treads sit on steel stringers, concrete and metal are all one. v40:
 * the treads wear the finish whole, texture and all.
 */
function stairMaterials(finish: StairFinish, look: Drawn): { tread: MeshStandardMaterial; stringer: MeshStandardMaterial } {
  const tread = surfaceMaterial('stair', finish, seeThrough(look))
  return { tread, stringer: finish.kind === 'wood' ? surfaceMaterial('trim', DEFAULT_FINISH.steel(), seeThrough(look)) : tread }
}

function StairMaterial({ look, material }: { look: Drawn; material: MeshStandardMaterial }) {
  // Keyed: three.js does not recompile a material that turns transparent after its first frame.
  return look === 'invalid' ? (
    <meshStandardMaterial key={look} color={COLOR_INVALID} transparent opacity={INVALID_OPACITY} depthWrite={false} />
  ) : (
    <primitive key={look} object={material} attach="material" />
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
  stair: Pick<Stair, 'at' | 'dir' | 'width'> & Partial<Pick<Stair, 'finish' | 'kind' | 'turn' | 'split' | 'bends' | 'handrail' | 'going' | 'id' | 'levelId' | 'base' | 'railing' | 'style' | 'frame'>>
  /** v55 (SPEC v55 rule 11): where a handrail set to "auto" runs (openSides); all along both sides when left out */
  open?: OpenSides
  /** the metres it climbs from its bottom: stairRise (v13) */
  height: number
  /** where its bottom stands: the level's floor, plus the stair's bottom on a platform */
  base: number
  look: Drawn
  /** whether the treads and rails can be picked */
  pickable?: boolean
  onClick?: (event: ThreeEvent<MouseEvent>) => void
  onPointerDown?: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove?: (event: ThreeEvent<PointerEvent>) => void
  /** a saved stair's pick tag (SPEC v8); ghosts have none */
  userData?: Record<string, unknown>
}

interface PieceProps {
  look: Drawn
  raycast: Mesh['raycast']
  tread: MeshStandardMaterial
  stringer: MeshStandardMaterial
}

interface RailBox extends EndBox {
  at: [number, number, number]
  size: [number, number, number]
}

/** A handrail's straight piece between two of its points, in the stair's own frame; null for two in one spot. */
function railBox(a: RailPoint, b: RailPoint): (RailBox & { turn: Quaternion }) | null {
  const dir = new Vector3(b.f - a.f, b.y - a.y, b.s - a.s)
  const length = dir.length()
  if (length < 1e-6) return null
  const turn = new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), dir.normalize())
  return { at: [(a.f + b.f) / 2, (a.y + b.y) / 2, (a.s + b.s) / 2], size: [length, HANDRAIL_SECTION, HANDRAIL_SECTION], turn }
}

/** The post at one of its points. */
const postBox = (p: RailPoint): RailBox => ({ at: [p.f, p.y - HANDRAIL_HEIGHT / 2, p.s], size: [HANDRAIL_POST, HANDRAIL_HEIGHT, HANDRAIL_POST] })

function RailSegment({ a, b, look, raycast, material }: { a: RailPoint; b: RailPoint; look: Drawn; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const box = railBox(a, b)
  if (!box) return null
  const solid = look === 'solid'
  return (
    <mesh position={box.at} quaternion={box.turn} castShadow={solid} receiveShadow={solid} raycast={raycast}>
      <TreadGeometry size={box.size} />
      <StairMaterial look={look} material={material} />
    </mesh>
  )
}

/** One handrail (SPEC v15 rule 10): its pieces along the stair and a post at each point, from the tread up to the rail. */
function StairRailMesh({ rail, look, raycast, material }: { rail: StairRail; look: Drawn; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const solid = look === 'solid'
  return (
    <>
      {rail.points.slice(1).map((p, i) => (
        <RailSegment key={i} a={rail.points[i]} b={p} look={look} raycast={raycast} material={material} />
      ))}
      {rail.points.map((p, i) => (
        <mesh key={'post' + i} position={postBox(p).at} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <TreadGeometry size={postBox(p).size} />
          <StairMaterial look={look} material={material} />
        </mesh>
      ))}
    </>
  )
}

/** The handrails as one thing, which a click may just miss (SPEC v55 rule 46). `rails` as text: they are worked out anew on every render. */
function NearRails({ rails, pickable, children }: { rails: string; pickable: boolean; children: ReactNode }) {
  const ends = useMemo(() => {
    if (!pickable) return null
    return () => {
      const lines = (JSON.parse(rails) as StairRail[]).map(({ points }) => points)
      return boxEnds(lines.flatMap((points) => [...points.slice(1).flatMap((p, i) => railBox(points[i], p) ?? []), ...points.map(postBox)]))
    }
  }, [rails, pickable])
  return <group ref={useNearby(ends)}>{children}</group>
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

/** A landing: a tread-thick top on a deeper block, the stringers' material. */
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

/** The stair itself, shared by the saved stairs and the ghost, which has a light line round it (SPEC v55 rule 21). */
export function StairParts(props: StairPartsProps) {
  const parts = <StairBody {...props} />
  return props.look === 'ghost' ? <GhostOutline>{parts}</GhostOutline> : parts
}

/** Local +x climbs, +z is to the climber's right. */
function StairBody({ stair, open, height, base, look, pickable, ...handlers }: StairPartsProps) {
  const along = stairDirection(stair.dir)
  // Mesh.prototype.raycast is the default; the no-op keeps the stair out of other tools' picks.
  const raycast = pickable ? Mesh.prototype.raycast : noRaycast
  // v55 (SPEC v55 rule 14): a stair with a style is drawn in it; Plain, and a spiral, as ever.
  const style = stairStyleOf(stair)
  if (style)
    return (
      <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
        <StyledStairParts stair={{ ...stair, style }} height={height} look={look} pickable={pickable ?? false} />
      </group>
    )
  const { tread, stringer } = stairMaterials(stair.finish ?? DEFAULT_FINISH.stair(), look)
  const plan = stairPlan({ ...stair, going: stair.going }, height)
  const piece = { look, raycast, tread, stringer }
  const rails = stairRails(stair, plan, open)

  return (
    <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
      {plan.flights.map((flight, i) => (
        <FlightParts key={i} flight={flight} width={stair.width} {...piece} />
      ))}
      {plan.landings.map((landing, i) => (
        <LandingParts key={i} landing={landing} {...piece} />
      ))}
      {plan.spiral ? <SpiralParts spiral={plan.spiral} height={height} {...piece} /> : null}
      <NearRails rails={JSON.stringify(rails)} pickable={pickable ?? false}>
        {rails.map((rail, i) => (
          <StairRailMesh key={i} rail={rail} look={look} raycast={raycast} material={stringer} />
        ))}
      </NearRails>
    </group>
  )
}
