// The wall and room tools: press, drag, release.
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Mesh } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY } from '../../core/constants'
import { bottomOf, currentLevel, useActiveLevel, wallTop } from '../../core/levels'
import { snapsOff } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import { fingerCancelled, tapAllowed } from '../../core/pointer'
import { useToolKey } from '../../core/toolKeys'
import type { Opening, Vec2, WallFinish } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { LOW_WALL_HEIGHT } from '../bar/partPictures'
import { surfaceMaterial } from '../finishes/materials'
import { SizeBox } from '../sizes/SizeBox'
import { currentTypedSize, sizeKey, useTypedSize, useTypedSizeStore } from '../sizes/sizeStore'
import { parseSize } from '../sizes/typedSize'
import { clearSnapMark, useSnapMark, useSnapRadius } from '../snapping'
import { dragEnd, freeEndAt, ghostLabel, layOut, sizedDrag, wallTurnAt, type DrawKind } from './drawing'
import { landOn } from './landing'
import { insertWalls, newWall, type Segment, type WallHow } from './graph'
import { LABEL_LIFT, labelStyle } from './label'
import { samePoint } from './planar'
import { drawnFields } from './thickness'
import { useWallSettings } from './wallSettings'
import { WallBody } from './WallBody'
import { wallEnds } from './wallShape'

const GHOST_OPACITY = 0.7
const NO_OPENINGS: Opening[] = []
const TOO_SHARP = 'Too sharp for a curve'
const MARKER_RADIUS = 0.11
const MARKER_Y = 0.05
/** R turns a room this many degrees, Shift+R the other way (SPEC v19 rule 1). */
const TURN_STEP = 15

/** Ghosts and the marker are only drawn, never picked. */
const noRaycast = () => null

/** Kept in [0, 360). */
const normalDeg = (degrees: number) => ((degrees % 360) + 360) % 360

/** Shift is not in the tool key route, so the window hears it on the press, as the furniture tool does. */
let shiftHeld = false
const noteShift = (event: KeyboardEvent) => void (shiftHeld = event.shiftKey)

interface Drag {
  start: Vec2
  end: Vec2
}

/** The thickness and body the wall tool gives new walls; the room tool's walls are 15 cm and centred (SPEC v12 rule 11). */
const fieldsFor = (kind: DrawKind) => (kind === 'wall' ? drawnFields(useWallSettings.getState()) : {})
/** v13: a drawn wall stands on the platform under its middle (SPEC v13 rule 10). v57 (SPEC v57 rule 8): and is low while that picture is in the hand. */
const howFor = (kind: DrawKind): WallHow => ({ stand: true, low: kind === 'wall' && useWallSettings.getState().look === 'low' ? LOW_WALL_HEIGHT : undefined })

function placeWalls(kind: DrawKind, { start, end }: Drag, turn: number, tangent: Vec2 | null): void {
  const segments = layOut(kind, start, end, turn, tangent)
  // A curve that would turn more than 180° lays nothing (SPEC v19 rule 2).
  if (!segments) return useUI.getState().toast(TOO_SHARP)
  const result = insertWalls(useHouse.getState().doc, segments, currentLevel().id, fieldsFor(kind), howFor(kind))
  if ('error' in result) useUI.getState().toast(result.error)
  if (!('doc' in result)) return
  useHouse.getState().commit(kind === 'wall' ? 'Draw wall' : 'Draw room', (draft) => {
    draft.walls = result.doc.walls
    draft.openings = result.doc.openings
    draft.shapes = result.doc.shapes
    // A member wall split or joined stays in its repeat (SPEC v13 rule 15).
    draft.repeats = result.doc.repeats
  })
}

const ghostMaterial = (finish: WallFinish) => surfaceMaterial('wall', finish, { opacity: GHOST_OPACITY, inDepth: true })
const refusedMaterial = (finish: WallFinish) => surfaceMaterial('wall', finish, { opacity: INVALID_OPACITY, tint: COLOR_INVALID, inDepth: true })

/** v57: the walls to be, each as itself where it would stand; red, with the reason, where they cannot be laid. */
function Ghost({ kind, start, end, turn, segments }: Drag & { kind: DrawKind; turn: number; segments: Segment[] }) {
  const doc = useHouse((s) => s.doc)
  const { id: levelId, base, height } = useActiveLevel()
  const { refused, walls } = useMemo(() => {
    const [fields, how] = [fieldsFor(kind), howFor(kind)]
    const result = insertWalls(doc, segments, levelId, fields, how)
    // One that goes nowhere yet has nothing to show.
    const lines = segments.filter(([a, b]) => !samePoint(a, b))
    return { refused: 'error' in result ? result.error : null, walls: lines.map(([a, b, bulge = 0], i) => newWall(doc, { id: `ghost-${i}`, levelId, a, b, bulge, ...fields }, how)) }
  }, [doc, segments, levelId, kind])
  if (segments.length === 0) return null
  const ends = wallEnds(walls)
  const top = walls.reduce((most, wall) => Math.max(most, wallTop(doc, wall)), 0) || height

  return (
    <group position-y={base}>
      {walls.map((wall) => (
        <group key={wall.id} name="wall-ghost" position-y={bottomOf(wall)}>
          <WallBody
            wall={wall}
            openings={NO_OPENINGS}
            cutHeight={wallTop(doc, wall) - bottomOf(wall)}
            ends={ends.get(wall.id)!}
            materialFor={refused === null ? ghostMaterial : refusedMaterial}
            outside="left"
            raycast={noRaycast}
          />
        </group>
      ))}
      {/* zIndexRange keeps the label under the HUD. */}
      <Html
        position={[(start.x + end.x) / 2, top + LABEL_LIFT, (start.z + end.z) / 2]}
        center
        zIndexRange={[0, 0]}
        style={labelStyle}
      >
        {ghostLabel(kind, start, end, turn)}
        {refused === null ? null : <div>{refused}</div>}
      </Html>
      {/* The typed size, by the end the ghost shows (SPEC v14 rule 11). */}
      <SizeBox at={end} y={top} />
    </group>
  )
}

/** Mounted only while its tool is active, so a tool change drops any drag and the room's turn starts again at 0. */
export function DrawTool({ kind }: { kind: DrawKind }) {
  const [drag, setDrag] = useState<Drag | null>(null)
  // Events can outrun renders, so the handlers read the ref; the state is what is drawn.
  const current = useRef<Drag | null>(null)
  // The room's turn in degrees (SPEC v19 rule 1), remembered until the tool closes.
  const [turn, setTurnState] = useState(0)
  const turnRef = useRef(0)
  const setTurn = (next: number) => {
    turnRef.current = next
    setTurnState(next)
  }
  // The tangent a Curve drag leaves its free wall end along; null for a straight drag (SPEC v19 rule 2).
  const tangent = useRef<Vec2 | null>(null)
  // The same tangent as state, for the ghost to draw from.
  const [tangentShown, setTangentShown] = useState<Vec2 | null>(null)
  const marker = useRef<Mesh>(null)
  const { base } = useActiveLevel()
  const radiusAt = useSnapRadius()
  // The Ctrl state of the last pointer event, for the cursor dot, which is drawn between events.
  const ctrl = useRef(false)
  // The last raw pointer point, so an R press can turn a drag in progress.
  const lastPointer = useRef<Vec2 | null>(null)
  // A typed size takes the drag's length (SPEC v14 rule 11). The text is read here so each key redraws the ghost.
  const typed = useTypedSizeStore((s) => s.text)
  const size = useMemo(() => parseSize(typed), [typed])
  const lot = useHouse((s) => s.doc.lot)
  const shown = drag ? sizedDrag({ lot }, kind, drag, size, turn) : null
  const laid = shown ? layOut(kind, shown.start, shown.end, turn, tangentShown) : null
  useTypedSize(drag !== null)
  // Where a press at point lands, at the height of this tool's plane.
  const land = (point: Vec2, ctrlKey: boolean) => landOn(point, radiusAt(point.x, base, point.z), base, ctrlKey)
  // A wall on its 45° ray, with no exact catch, shows no marker: the end is not on the caught object.
  // A Curve drag from a free end ends on the grid or an object catch, never on the 45° ray (SPEC v19 rule 2).
  const endAt = (point: Vec2, start: Vec2, shift: boolean, ctrlKey: boolean): Vec2 => {
    const { caught } = land(point, ctrlKey)
    // v56 (SPEC v56 rule 11): nor with Alt held, when nothing catches either.
    const free = shift || tangent.current !== null || snapsOff()
    if (kind === 'wall' && !free && !caught?.exact) clearSnapMark()
    return dragEnd(useHouse.getState().doc, kind, start, point, free, caught, turnRef.current)
  }
  // Clearing the marker goes with every change to the drag, so it never outlives the drag.
  const show = (next: Drag | null) => {
    current.current = next
    setDrag(next)
    if (!next) clearSnapMark()
  }

  const pointer = useGroundPointer(base, {
    onDown: (point, event) => {
      ctrl.current = event.ctrlKey
      lastPointer.current = point
      const doc = useHouse.getState().doc
      const levelId = currentLevel().id
      const landed = land(point, event.ctrlKey).at
      // With Curve on, a press on a wall's free end starts there, leaving along the wall (SPEC v19 rule 2).
      // v56: with Alt held no end and no wall takes hold of the press.
      const free = kind === 'wall' && !snapsOff() && useWallSettings.getState().look === 'curve' ? freeEndAt(doc, levelId, landed, radiusAt(point.x, base, point.z)) : null
      tangent.current = free?.tangent ?? null
      setTangentShown(tangent.current)
      // A room whose press corner lies on a straight wall starts turned along it (SPEC v19 rule 1).
      if (kind === 'room' && !snapsOff()) {
        const along = wallTurnAt(doc, levelId, landed)
        if (along !== null) setTurn(along)
      }
      const start = free ? free.at : landed
      show({ start, end: start })
    },
    onMove: (point, event) => {
      ctrl.current = event.ctrlKey
      lastPointer.current = point
      const held = current.current
      if (!held) return
      // The release never reached us (the browser cancelled the pointer).
      if (!(event.buttons & 1)) return show(null)
      const end = endAt(point, held.start, event.shiftKey, event.ctrlKey)
      if (!samePoint(end, held.end)) show({ start: held.start, end })
    },
    // Also arrives with no drag in progress: after Esc, or a press that began elsewhere.
    onUp: (point, event) => {
      const held = current.current
      if (!held) return
      // v20 rule 2: a release of a touch a second finger joined places nothing.
      if (!tapAllowed(event)) return show(null)
      const end = endAt(point, held.start, event.shiftKey, event.ctrlKey)
      const placed = sizedDrag(useHouse.getState().doc, kind, { start: held.start, end }, currentTypedSize(), turnRef.current)
      show(null)
      placeWalls(kind, placed, turnRef.current, tangent.current)
    },
  })
  // Escape takes a typed size first; the drag is cancelled by the next one (SPEC v14 rule 11).
  useToolKey('Escape', () => {
    if (sizeKey('Escape')) return true
    show(null)
  })
  useToolKey('Backspace', () => sizeKey('Backspace'))
  // Enter places the drag with its typed size, as a release does. Without a drag or a size it does nothing.
  useToolKey('Enter', () => {
    const held = current.current
    const typedSize = currentTypedSize()
    if (!held || !typedSize) return false
    const placed = sizedDrag(useHouse.getState().doc, kind, held, typedSize, turnRef.current)
    show(null)
    placeWalls(kind, placed, turnRef.current, tangent.current)
    return true
  })
  // R turns a room a step (SPEC v19 rule 1); a drag in progress turns with it. Walls take no R.
  useToolKey('R', () => {
    if (kind !== 'room') return false
    setTurn(normalDeg(turnRef.current + (shiftHeld ? -TURN_STEP : TURN_STEP)))
    const held = current.current
    const pointer = lastPointer.current
    if (held && pointer) show({ start: held.start, end: endAt(pointer, held.start, false, ctrl.current) })
    return true
  })
  // A release that points above the horizon misses the ground, so onUp never
  // runs; the window hears it, after the canvas has had its turn.
  useEffect(() => {
    const release = (event: PointerEvent) => {
      const held = current.current
      if (event.button !== 0 || !held) return
      current.current = null
      setDrag(null)
      clearSnapMark()
      if (!tapAllowed(event)) return
      placeWalls(kind, sizedDrag(useHouse.getState().doc, kind, held, currentTypedSize(), turnRef.current), turnRef.current, tangent.current)
    }
    // v20 rule 2: a second finger landing gives the drag up, placing nothing.
    const cancel = (event: Event) => {
      if (!fingerCancelled(event) || !current.current) return
      current.current = null
      setDrag(null)
      clearSnapMark()
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [kind])
  // The Shift state of the last key, for R and Shift+R.
  useEffect(() => {
    window.addEventListener('keydown', noteShift, true)
    return () => window.removeEventListener('keydown', noteShift, true)
  }, [])
  // The tool going away takes its marker with it.
  useEffect(() => () => clearSnapMark(), [])

  useFrame(() => {
    const dot = marker.current
    if (!dot) return
    const point = pointer.current
    const held = current.current
    dot.visible = point !== null
    if (!point) {
      if (useSnapMark.getState().hit) clearSnapMark()
      return
    }
    // During a drag the dot sits on the end the ghost shows; otherwise where a press would land.
    const at = held ? sizedDrag(useHouse.getState().doc, kind, held, currentTypedSize(), turnRef.current).end : land(point, ctrl.current).at
    dot.position.set(at.x, base + MARKER_Y, at.z)
  })

  return (
    <>
      <mesh ref={marker} visible={false} raycast={noRaycast} renderOrder={1}>
        <sphereGeometry args={[MARKER_RADIUS, 16, 12]} />
        {/* Drawn over walls, so the grid point stays visible behind them. */}
        <meshBasicMaterial color={COLOR_POP} transparent depthTest={false} />
      </mesh>
      {shown && laid ? <Ghost kind={kind} {...shown} turn={turn} segments={laid} /> : null}
      {shown && !laid ? (
        <Html position={[shown.end.x, base + LABEL_LIFT, shown.end.z]} center zIndexRange={[0, 0]} style={labelStyle}>
          {TOO_SHARP}
        </Html>
      ) : null}
    </>
  )
}
