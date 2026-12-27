// A stair as it is drawn, from its plan: treads, side rails, landings, a spiral's post and wedges, and its handrails. Shared by
// the saved stairs and the stair tool's ghost; picking, dragging and mounting are StairMeshes'.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, type ReactNode } from 'react'
import { BoxGeometry, ExtrudeGeometry, Matrix4, Mesh, Quaternion, Shape, Vector2, Vector3, type MeshStandardMaterial } from 'three'
import { COLOR_INVALID, INVALID_OPACITY, STAIR_SPIRAL_STEP } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairDirection, stairPlan, type StairFlight, type StairLanding, type StairLocal, type StairSpiral } from '../../core/stairs'
import type { Stair, StairFinish } from '../../core/types'
import { surfaceMaterial } from '../finishes/materials'
import { metricUVs } from '../finishes/uv'
import { GhostOutline } from '../../scene/highlight/GhostOutline'
import { STRINGER_WIDTH, TREAD_THICKNESS, flightProfile, flightTreads, landingBoxes, turningProfile, type StairBox } from './stairGeometry'
import { HANDRAIL_SECTION, railDraws, type OpenSides, type RailDraw, type RailPoint, type RailPost } from './handrails'
import { nearBoxes, useNearby, type EndBox } from '../railings/nearby'
import { seeThrough, type Drawn } from '../stairStyles/ghost'
import { stairStyleOf } from '../stairStyles/layout'
import { StyledStairParts } from '../stairStyles/StyledStair'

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

/** A tread, its texture laid in metres. `lean`: how far its upper side is pushed along x for each metre of its height. */
function TreadGeometry({ size, lean = 0 }: { size: [number, number, number]; lean?: number }) {
  const [x, y, z] = size
  const geometry = useMemo(() => {
    const box = new BoxGeometry(x, y, z)
    if (lean !== 0) box.applyMatrix4(new Matrix4().makeShear(0, 0, lean, 0, 0, 0))
    return metricUVs(box)
  }, [x, y, z, lean])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={geometry} attach="geometry" />
}

interface StairPartsProps {
  /** its finish; a new stair's default when left out */
  stair: Pick<Stair, 'at' | 'dir' | 'width'> & Partial<Pick<Stair, 'finish' | 'kind' | 'turn' | 'split' | 'bends' | 'handrail' | 'going' | 'id' | 'levelId' | 'base' | 'railing' | 'style' | 'frame'>>
  /** v55 (SPEC v55 rule 11): where a handrail set to "auto" runs (openSides); all along both sides when left out */
  open?: OpenSides
  /** what of the house one in a style is laid out by, as text (stairStyles/layout stairSite); read from the house as shown when left out */
  site?: string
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
interface RailPiece extends RailBox {
  turn: Quaternion
  /** what makes its cut ends upright (TreadGeometry) */
  lean: number
}

/** A handrail's straight piece between two of its points, in the stair's own frame; null for two in one spot, and for a step up inside a post. */
function railBox(a: RailPoint, b: RailPoint, round: boolean, plumb: boolean): RailPiece | null {
  const dir = new Vector3(b.f - a.f, b.y - a.y, b.s - a.s)
  const length = dir.length()
  if (length < 1e-6) return null
  dir.normalize()
  const turn = new Quaternion()
  // v55: its sides stay upright whichever way it climbs; round a spiral it is turned the short way from +x, as it always was.
  const across = new Vector3().crossVectors(dir, new Vector3(0, 1, 0))
  const upright = across.lengthSq() < 1e-9
  if (plumb && upright) return null
  if (round || upright) turn.setFromUnitVectors(new Vector3(1, 0, 0), dir)
  else turn.setFromRotationMatrix(new Matrix4().makeBasis(dir, new Vector3().crossVectors(across.normalize(), dir), across))
  return { at: [(a.f + b.f) / 2, (a.y + b.y) / 2, (a.s + b.s) / 2], size: [length, HANDRAIL_SECTION, HANDRAIL_SECTION], turn, lean: plumb ? dir.y / Math.hypot(dir.x, dir.z) : 0 }
}

const postBox = ({ f, s, wide, bottom, top }: RailPost): RailBox => ({ at: [f, (bottom + top) / 2, s], size: [wide.f, top - bottom, wide.s] })

function RailSegment({ a, b, round, plumb, look, raycast, material }: { a: RailPoint; b: RailPoint; round: boolean; plumb: boolean; look: Drawn; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const box = railBox(a, b, round, plumb)
  if (!box) return null
  const solid = look === 'solid'
  return (
    <mesh position={box.at} quaternion={box.turn} castShadow={solid} receiveShadow={solid} raycast={raycast}>
      <TreadGeometry size={box.size} lean={box.lean} />
      <StairMaterial look={look} material={material} />
    </mesh>
  )
}

/** One handrail (SPEC v15 rule 10): its pieces along the stair and its posts, from the tread or the landing up to the rail. */
function StairRailMesh({ rail, round, look, raycast, material }: { rail: RailDraw; round: boolean; look: Drawn; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const solid = look === 'solid'
  return (
    <>
      {rail.points.slice(1).map((p, i) => (
        <RailSegment key={i} a={rail.points[i]} b={p} round={round} plumb={rail.plumb} look={look} raycast={raycast} material={material} />
      ))}
      {rail.posts.map((p, i) => (
        <mesh key={'post' + i} position={postBox(p).at} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <TreadGeometry size={postBox(p).size} />
          <StairMaterial look={look} material={material} />
        </mesh>
      ))}
    </>
  )
}

/** The handrails as one thing, which a click may just miss (SPEC v55 rule 46). `rails` as text: they are worked out anew on every render. */
function NearRails({ rails, round, pickable, children }: { rails: string; round: boolean; pickable: boolean; children: ReactNode }) {
  const shape = useMemo(() => {
    if (!pickable) return null
    return nearBoxes(() => (JSON.parse(rails) as RailDraw[]).flatMap(({ points, posts, plumb }) => [...points.slice(1).flatMap((p, i) => railBox(points[i], p, round, plumb) ?? []), ...posts.map(postBox)]))
  }, [rails, round, pickable])
  return <group ref={useNearby(shape)}>{children}</group>
}

/** One straight run of open-riser steps with a rail each side. Local +x climbs from its foot. `turns`: it is part of a stair with a landing. */
function FlightParts({ flight, width, turns, ...piece }: PieceProps & { flight: StairFlight; width: number; turns: boolean }) {
  const { look, raycast, tread, stringer } = piece
  const { risers, going, bottom, top } = flight
  const rails = useMemo(() => {
    const outline = turns ? turningProfile({ risers, going, bottom, top }, bottom > 0) : flightProfile(risers, top - bottom, going)
    return outline.length > 0 ? new Shape(outline.map((p) => new Vector2(p.along, p.up))) : null
  }, [risers, going, bottom, top, turns])
  const solid = look === 'solid'
  return (
    <group position={[flight.at.f, 0, flight.at.s]} rotation-y={Math.atan2(-flight.along.s, flight.along.f)}>
      {flightTreads(flight).map(({ from, to, top }) => (
        <mesh key={from} position={[(from + to) / 2, top - TREAD_THICKNESS / 2, 0]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <TreadGeometry size={[to - from, TREAD_THICKNESS, width - 2 * STRINGER_WIDTH]} />
          <StairMaterial look={look} material={tread} />
        </mesh>
      ))}
      {(rails ? [-width / 2, width / 2 - STRINGER_WIDTH] : []).map((z, side) => (
        <mesh key={side} position={[0, flight.bottom, z]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
          <extrudeGeometry args={[rails!, RAIL_EXTRUDE]} />
          <StairMaterial look={look} material={stringer} />
        </mesh>
      ))}
    </group>
  )
}

function UprightBox({ box, look, raycast, material }: { box: StairBox; look: Drawn; raycast: Mesh['raycast']; material: MeshStandardMaterial }) {
  const { from, to, bottom, top } = box
  const solid = look === 'solid'
  return (
    <mesh position={[(from.f + to.f) / 2, (bottom + top) / 2, (from.s + to.s) / 2]} castShadow={solid} receiveShadow={solid} raycast={raycast}>
      <TreadGeometry size={[to.f - from.f, top - bottom, to.s - from.s]} />
      <StairMaterial look={look} material={material} />
    </mesh>
  )
}

/** A landing: a tread-thick top on a deeper block, between edges of the stringers' material. `along`: the way the flight before it climbs. */
function LandingParts({ landing, along, ...piece }: PieceProps & { landing: StairLanding; along: StairLocal }) {
  const { look, raycast, tread, stringer } = piece
  const { board, block, edges } = landingBoxes(landing, along)
  return (
    <>
      <UprightBox box={board} look={look} raycast={raycast} material={tread} />
      {[block, ...edges].map((box, i) => (
        <UprightBox key={i} box={box} look={look} raycast={raycast} material={stringer} />
      ))}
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

/** The stair without the line. Local +x climbs, +z is to the climber's right. */
export function StairBody({ stair, open, site, height, base, look, pickable, ...handlers }: StairPartsProps) {
  const along = stairDirection(stair.dir)
  // Mesh.prototype.raycast is the default; the no-op keeps the stair out of other tools' picks.
  const raycast = pickable ? Mesh.prototype.raycast : noRaycast
  // v55 (SPEC v55 rule 14): a stair with a style is drawn in it; Plain, and a spiral, as ever.
  const style = stairStyleOf(stair)
  if (style)
    return (
      <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
        <StyledStairParts stair={{ ...stair, style }} height={height} site={site} look={look} pickable={pickable ?? false} />
      </group>
    )
  const { tread, stringer } = stairMaterials(stair.finish ?? DEFAULT_FINISH.stair(), look)
  const plan = stairPlan({ ...stair, going: stair.going }, height)
  const piece = { look, raycast, tread, stringer }
  const rails = railDraws(stair, plan, open)
  const round = plan.spiral !== null

  return (
    <group position={[stair.at.x, base, stair.at.z]} rotation-y={Math.atan2(-along.z, along.x)} {...handlers}>
      {plan.flights.map((flight, i) => (
        <FlightParts key={i} flight={flight} width={stair.width} turns={plan.landings.length > 0} {...piece} />
      ))}
      {plan.landings.map((landing, i) => (
        <LandingParts key={i} landing={landing} along={plan.flights[i].along} {...piece} />
      ))}
      {plan.spiral ? <SpiralParts spiral={plan.spiral} height={height} {...piece} /> : null}
      <NearRails rails={JSON.stringify(rails)} round={round} pickable={pickable ?? false}>
        {rails.map((rail, i) => (
          <StairRailMesh key={i} rail={rail} round={round} look={look} raycast={raycast} material={stringer} />
        ))}
      </NearRails>
    </group>
  )
}
