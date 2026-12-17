// v36 (SPEC v36 rule 11): a pattern's points, curves and band on its face in 3D, while its card is open. Placing a
// point: a dot follows the pointer over the face and a click sets it. Drawing a curve: each click adds a point, Enter or
// a double click ends it, Esc gives it up. Otherwise each point, curve vertex and band edge is a handle that drags
// along the face. Every click and every drag is one undo step. Face metres as phase A's engine (faceFrame). v36 rule 14:
// a screen's face is its line unfolded, in pieces (one per segment); a face point lies on the piece holding its x. v38
// (SPEC v38 rule 10): a curved wall's face is in pieces along its line the same way.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, Plane, Vector3, type Intersection, type Ray, type Raycaster } from 'three'
import { COLOR_POP, HANDLE_COLOR } from '../../../core/constants'
import { bottomOf, useLevelPlace, wallTop } from '../../../core/levels'
import { facadeLimits } from '../../../core/openingShape'
import { clickSlop, touchScale } from '../../../core/pointer'
import { useHouse } from '../../../core/store'
import { useToolKey } from '../../../core/toolKeys'
import type { FacadePattern, Railing, Side, Wall } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { HandleRim } from '../../../scene/HandleRim'
import { handleColor, pixelsPerMetre } from '../../../scene/handleLook'
import { screenPattern, screenSegments, segmentFrame } from '../../railings/screen/screenFace'
import { arcOf } from '../../walls/arc'
import { editPattern, withDriver } from '../facadeEdit'
import { curvedFacePieces, faceFrame, faceToWorld, pathToWorld, piecesToWorld, roundCentimetre, worldToFace, wrapPieces, type FaceFrame, type FacePiece } from './faceFrame'
import { wrapDrawOf, type WrapLayout } from '../wrap/wrapLayout'
import { dragPreview, handleSpecs, placedDriver, type HandleSpec } from './faceHandles'
import { hostKey, type PatternHost } from './patternHost'
import { stopPlacing, useFacePlacing } from './placingStore'

/** Handles and lines stand this far out of the face, so they are not lost in it. */
const LIFT = 0.02
const HANDLE_RADIUS = 0.06
const HANDLE_MIN_PX = 14
/** The click-catcher reaches this far past the face's edges, so a point can be set at its very edge. */
const MARGIN = 0.5

const noRaycast = () => null
const seen = new Vector3()
const hit = new Vector3()

/** Hits on what is drawn over the face come first, before the wall and the layer behind. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (own.length) intersects.push({ ...own[0], distance: 0 })
}

const planeOf = (frame: FaceFrame) => new Plane().setFromNormalAndCoplanarPoint(new Vector3(frame.out[0], 0, frame.out[1]), new Vector3(...frame.origin))

/** Where a ray meets one piece's plane, face metres, and how far along the ray; null when it misses or the stretch. */
function pieceHit(ray: Ray, pieces: readonly FacePiece[], planes: readonly Plane[], i: number): { x: number; y: number; distance: number } | null {
  const piece = pieces[i]
  if (!piece || !ray.intersectPlane(planes[i], hit)) return null
  const p = worldToFace(piece.frame, [hit.x, hit.y, hit.z])
  if ((i > 0 && p.x < piece.x0 - 1e-9) || (i < pieces.length - 1 && p.x > piece.x1 + 1e-9)) return null
  return { x: p.x, y: p.y, distance: ray.origin.distanceTo(hit) }
}

/**
 * Where a pointer ray meets the face, in face metres rounded to a centimetre; null when it misses. On a face in pieces,
 * the nearest piece whose stretch holds the point it meets (the first and last reach on past the face's ends). v36 E2
 * review: a piece's plane goes on past the face, so on a face in pieces a hit counts only within the face's height
 * (and the catcher's margin), and the piece whose catcher the event met (`prefer`) comes first. Only when no piece's
 * hit is within the height (a handle dragged far above) is the nearest taken, as a face of one piece (a wall) always does.
 */
function facePointOf(ray: Ray, pieces: readonly FacePiece[], planes: readonly Plane[], height: number, prefer?: number): { x: number; y: number } | null {
  const hits = pieces.map((_, i) => pieceHit(ray, pieces, planes, i))
  const within = (h: { y: number } | null) => pieces.length === 1 || (h !== null && h.y >= -MARGIN && h.y <= height + MARGIN)
  const preferred = prefer === undefined ? null : hits[prefer]
  const nearest = (list: typeof hits) => list.reduce<(typeof hits)[number]>((best, h) => (h && (!best || h.distance < best.distance) ? h : best), null)
  const best = preferred && within(preferred) ? preferred : (nearest(hits.filter(within)) ?? nearest(hits))
  return best ? { x: roundCentimetre(best.x), y: roundCentimetre(best.y) } : null
}

/** The piece whose catcher an event met, if it met one. */
const caughtPiece = (event: ThreeEvent<PointerEvent | MouseEvent>): number | undefined => {
  const piece: unknown = event.object.userData.facePiece
  return typeof piece === 'number' ? piece : undefined
}

type Point3 = [number, number, number]

/**
 * Polylines drawn over everything, one pixel wide: plain line segments, which both renderers draw (drei's Line uses a
 * material the WebGPU renderer of the New look cannot build).
 */
function Polylines({ lines, color }: { lines: Point3[][]; color: string }) {
  const key = JSON.stringify(lines)
  const geometry = useMemo(() => {
    const flat: number[] = []
    for (const points of JSON.parse(key) as Point3[][]) for (let i = 1; i < points.length; i++) flat.push(...points[i - 1], ...points[i])
    return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(flat, 3))
  }, [key])
  useEffect(() => () => geometry.dispose(), [geometry])
  // No segments draws nothing: WebGPU warns about a draw of zero vertices.
  if (geometry.getAttribute('position').count === 0) return null
  return (
    <lineSegments geometry={geometry} renderOrder={9} raycast={noRaycast}>
      <lineBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
    </lineSegments>
  )
}

/** A dot that keeps a least size on screen. */
function Dot({ at, color, radius = HANDLE_RADIUS }: { at: [number, number, number]; color: string; radius?: number }) {
  const mesh = useRef<Mesh>(null)
  useScreenSize(mesh, radius)
  return (
    <mesh ref={mesh} position={at} renderOrder={10} raycast={noRaycast}>
      <sphereGeometry args={[radius, 16, 12]} />
      <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={radius} renderOrder={10} />
    </mesh>
  )
}

/** A handle's scale, so it keeps HANDLE_MIN_PX across from far away (as the railing's handles do). */
function useScreenSize(mesh: RefObject<Mesh | null>, radius: number) {
  useFrame(({ camera, size }) => {
    const node = mesh.current
    if (!node) return
    const depth = -seen.copy(node.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    node.scale.setScalar(Math.max(1, (HANDLE_MIN_PX * touchScale()) / 2 / radius / metre))
  })
}

interface HandleProps {
  spec: HandleSpec
  pieces: readonly FacePiece[]
  planes: readonly Plane[]
  host: PatternHost
  stored: FacadePattern
  /** face metres from its bottom to its top */
  height: number
}

/** One draggable handle: previews in the placing store while held, one commit on release. */
function FaceHandle({ spec, pieces, planes, host, stored, height }: HandleProps) {
  const mesh = useRef<Mesh>(null)
  const session = useRef<{ end: (commit: boolean) => void; from: { x: number; y: number }; moved: boolean; doc: unknown } | null>(null)
  const [hovered, setHovered] = useState(false)
  const held = useFacePlacing((s) => s.drag?.handle === spec.name)
  useScreenSize(mesh, HANDLE_RADIUS)
  useEffect(() => () => session.current?.end(false), [])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const end = (commit: boolean) => {
      if (!session.current) return
      const { moved, doc } = session.current
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      const { drag } = useFacePlacing.getState()
      if (drag?.handle !== spec.name) return
      useFacePlacing.setState({ drag: null })
      // An undo (or any other change) while held wins: the drag ends without putting its pattern back.
      if (commit && moved && useHouse.getState().doc === doc) editPattern(host, spec.label, () => drag.pattern)
    }
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false, doc: useHouse.getState().doc }
    useFacePlacing.setState({ drag: { handle: spec.name, pattern: stored } })
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const active = session.current
    if (!active) return
    if (!(event.buttons & 1) || useHouse.getState().doc !== active.doc) return active.end(false)
    active.moved ||= Math.hypot(event.clientX - active.from.x, event.clientY - active.from.y) > clickSlop()
    if (!active.moved) return
    const point = facePointOf(event.ray, pieces, planes, height)
    if (!point) return
    useFacePlacing.setState({ drag: { handle: spec.name, pattern: dragPreview(spec, point, stored) } })
  }

  return (
    <mesh
      ref={mesh}
      name={`facade-handle:${spec.name}`}
      position={piecesToWorld(pieces, spec.x, spec.y, LIFT)}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(event) => event.stopPropagation()}
    >
      <sphereGeometry args={[HANDLE_RADIUS, 16, 12]} />
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={HANDLE_RADIUS} renderOrder={10} />
    </mesh>
  )
}

interface FaceProps {
  host: PatternHost
  /** the face's flat stretches, in order along it */
  pieces: readonly FacePiece[]
  /** face metres from its bottom to its top */
  height: number
  stored: FacadePattern
}

function FaceHandlesOf({ host, pieces, height, stored }: FaceProps) {
  const placing = useFacePlacing((s) => s.placing)
  const curve = useFacePlacing((s) => s.curve)
  const drag = useFacePlacing((s) => s.drag)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const planes = useMemo(() => pieces.map((piece) => planeOf(piece.frame)), [pieces])
  const rule = placing ? stored.rules[placing.ruleIndex] : undefined

  // A rule that is no longer a point or curve (undo, another driver) ends the placing.
  useEffect(() => {
    if (placing && rule?.driver.kind !== placing.kind) stopPlacing()
  }, [placing, rule])

  const finishCurve = () => {
    if (!placing || placing.kind !== 'curve' || !rule) return
    const driver = placedDriver(rule.driver, 'curve', null, useFacePlacing.getState().curve)
    if (driver) editPattern(host, 'Draw facade curve', withDriver(placing.ruleIndex, driver))
    stopPlacing()
  }
  useToolKey('Enter', () => {
    if (placing?.kind !== 'curve') return
    finishCurve()
    return true
  })
  // Asked first: Esc while placing only stops placing; the selection and the card stay (a second Esc is as before).
  useToolKey(
    'Escape',
    () => {
      if (!placing) return
      stopPlacing()
      return true
    },
    true,
  )

  if (!pieces.length) return null
  const shown = drag?.pattern ?? stored
  const at = (x: number, y: number) => piecesToWorld(pieces, x, y, LIFT)
  const path = (points: { x: number; y: number }[]) => pathToWorld(pieces, points, LIFT)

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (!placing || !rule || event.delta > clickSlop()) return
    const point = facePointOf(event.ray, pieces, planes, height, caughtPiece(event))
    if (!point) return
    if (placing.kind === 'point') {
      const driver = placedDriver(rule.driver, 'point', point, [])
      if (driver) editPattern(host, 'Place facade point', withDriver(placing.ruleIndex, driver))
      stopPlacing()
      return
    }
    useFacePlacing.setState((s) => ({ curve: [...s.curve, { x: point.x, z: point.y }] }))
  }

  const lines: Point3[][] = []
  for (const r of shown.rules) if (r.driver.kind === 'curve') lines.push(path(r.driver.points.map((p) => ({ x: p.x, y: p.z }))))
  const band = shown.band
  if (band) lines.push(path([{ x: band.x0, y: band.y0 }, { x: band.x1, y: band.y0 }, { x: band.x1, y: band.y1 }, { x: band.x0, y: band.y1 }, { x: band.x0, y: band.y0 }]))
  const drawn = curve.map((p) => ({ x: p.x, y: p.z }))
  const preview = path(hover && placing?.kind === 'curve' ? [...drawn, hover] : drawn)

  return (
    <group name="facade-face-handles">
      <Polylines lines={lines} color={HANDLE_COLOR} />
      {placing ? (
        <>
          {pieces.map((piece, i) => {
            // The catcher reaches MARGIN past the face's own ends, not past the joints between its pieces.
            const from = i === 0 ? piece.x0 - MARGIN : piece.x0
            const to = i === pieces.length - 1 ? piece.x1 + MARGIN : piece.x1
            return (
              <mesh
                key={i}
                name="facade-face-catcher"
                position={faceToWorld(piece.frame, (from + to) / 2, height / 2, LIFT)}
                rotation-y={Math.atan2(piece.frame.out[0], piece.frame.out[1])}
                raycast={raycastFirst}
                userData={{ facePiece: i }}
                // A press on the face places; it never starts the wall's own drag beneath.
                onPointerDown={(event) => event.stopPropagation()}
                onPointerMove={(event) => {
                  event.stopPropagation()
                  setHover(facePointOf(event.ray, pieces, planes, height, caughtPiece(event)))
                }}
                onPointerOut={() => setHover(null)}
                onClick={onClick}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  finishCurve()
                }}
              >
                <planeGeometry args={[to - from, height + 2 * MARGIN]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} side={DoubleSide} />
              </mesh>
            )
          })}
          {hover ? <Dot at={at(hover.x, hover.y)} color={COLOR_POP} radius={HANDLE_RADIUS * 0.8} /> : null}
          {drawn.map((p, i) => (
            <Dot key={i} at={at(p.x, p.y)} color={COLOR_POP} radius={HANDLE_RADIUS * 0.8} />
          ))}
          <Polylines lines={[preview]} color={COLOR_POP} />
        </>
      ) : (
        handleSpecs(shown).map((spec) => <FaceHandle key={spec.name} spec={spec} pieces={pieces} planes={planes} host={host} stored={stored} height={height} />)
      )}
    </group>
  )
}

/**
 * A wall side's face standing on its bottom: a straight one as one piece from its start node; v38 (SPEC v38 rule 10) a
 * curved one in pieces along its line (curvedFacePieces).
 */
function WallFaceHandles({ host, wall, side, stored }: { host: PatternHost; wall: Wall; side: Side; stored: FacadePattern }) {
  const { base } = useLevelPlace(wall.levelId)
  const top = useHouse((s) => wallTop(s.doc, wall))
  const gap = useHouse((s) => {
    const layer = s.doc.walls[wall.id]?.facade?.[side]
    return layer ? facadeLimits(layer).gap : 0
  })
  const bottom = base + bottomOf(wall)
  const pieces = useMemo(() => {
    if (arcOf(wall)) return curvedFacePieces(wall, side, gap, bottom)
    const frame = faceFrame(wall, side, bottom)
    return frame ? [{ frame, x0: 0, x1: frame.length }] : []
  }, [wall, side, gap, bottom])
  return <FaceHandlesOf host={host} pieces={pieces} height={Math.max(0, top - bottomOf(wall))} stored={stored} />
}

/** v38 (SPEC v38 rule 13): a wrapped face's handles over the whole wrap, in wrap metres (its band and points are the wrap's). */
function WrapFaceHandles({ host, wall, layout, stored }: { host: PatternHost; wall: Wall; layout: WrapLayout; stored: FacadePattern }) {
  const { base } = useLevelPlace(wall.levelId)
  const walls = useHouse((s) => s.doc.walls)
  const pieces = useMemo(() => wrapPieces(walls, layout.faces, layout.layer.gap, base), [walls, layout, base])
  return <FaceHandlesOf host={host} pieces={pieces} height={layout.face.height} stored={stored} />
}

/** v36 (SPEC v36 rule 14): a screen's face, one piece per segment of its line, standing on the railing's foot. */
function ScreenFaceHandles({ host, railing, stored }: { host: PatternHost; railing: Railing; stored: FacadePattern }) {
  const { base } = useLevelPlace(railing.levelId)
  const bottom = base + (railing.base ?? 0)
  const pieces = useMemo(() => screenSegments(railing.nodes).map((segment) => ({ frame: segmentFrame(segment, bottom), x0: segment.s0, x1: segment.s1 })), [railing.nodes, bottom])
  return <FaceHandlesOf host={host} pieces={pieces} height={railing.height} stored={stored} />
}

/**
 * Mounted beside the walls: the handles of the face whose pattern card is open, for the selected wall (v38: a curved
 * one too) or (v36) the selected screen.
 */
export function PatternFaceHandles() {
  const face = useFacePlacing((s) => s.face)
  const tool = useUI((s) => s.tool)
  const selection = useUI((s) => s.selection)
  const wall = useHouse((s) => (face?.kind === 'wall' ? s.doc.walls[face.wallId] : undefined))
  const wrapped = useHouse((s) => (face?.kind === 'wall' ? (wrapDrawOf(s.doc, face.wallId, face.side)?.layout ?? null) : null))
  const railing = useHouse((s) => (face?.kind === 'railing' ? s.doc.railings[face.railingId] : undefined))
  if (!face || tool !== 'select') return null
  if (face.kind === 'railing') {
    const pattern = railing ? screenPattern(railing) : null
    if (!railing || !pattern || selection?.kind !== 'railing' || selection.id !== railing.id) return null
    return <ScreenFaceHandles key={hostKey(face)} host={face} railing={railing} stored={railing.facade!.pattern!} />
  }
  if (!wall || selection?.kind !== 'wall' || selection.id !== wall.id) return null
  const pattern = wall.facade?.[face.side]?.pattern
  if (!pattern) return null
  if (wrapped) return <WrapFaceHandles key={hostKey(face)} host={face} wall={wall} layout={wrapped} stored={pattern} />
  return <WallFaceHandles key={hostKey(face)} host={face} wall={wall} side={face.side} stored={pattern} />
}
