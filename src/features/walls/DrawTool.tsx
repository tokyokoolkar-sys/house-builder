// The wall and room tools: press, drag, release.
import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Mesh } from 'three'
import { COLOR_INVALID, COLOR_POP, INVALID_OPACITY, WALL_THICKNESS } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { dragEnd, ghostLabel, segmentsFor, snapPoint, type DrawKind } from './drawing'
import { insertWalls } from './graph'
import { LABEL_LIFT, labelStyle } from './label'
import { samePoint } from './planar'
import { wallRotationY } from './wallMath'
import { boxesFor, wallEnds } from './wallShape'
import { DEFAULT_FINISH } from '../../core/finishes'

const GHOST_OPACITY = 0.4
/** keeps a ghost drawn over an existing wall from flickering against it */
const GHOST_SWELL = 0.01
const MARKER_RADIUS = 0.11
const MARKER_Y = 0.05

/** Ghosts and the marker are only drawn, never picked. */
const noRaycast = () => null

interface Drag {
  start: Vec2
  end: Vec2
}

function placeWalls(kind: DrawKind, { start, end }: Drag): void {
  const result = insertWalls(useHouse.getState().doc, segmentsFor(kind, start, end), currentLevel().id)
  if ('error' in result) useUI.getState().toast(result.error)
  if (!('doc' in result)) return
  useHouse.getState().commit(kind === 'wall' ? 'Draw wall' : 'Draw room', (draft) => {
    draft.walls = result.doc.walls
    draft.openings = result.doc.openings
  })
}

/** The walls to be, standing on the active level at its height. */
function Ghost({ kind, start, end }: Drag & { kind: DrawKind }) {
  const doc = useHouse((s) => s.doc)
  const { id: levelId, base, height } = useActiveLevel()
  const invalid = useMemo(
    () => 'error' in insertWalls(doc, segmentsFor(kind, start, end), levelId),
    [doc, kind, start, end, levelId],
  )
  const sides = segmentsFor(kind, start, end).map(([a, b], i): Wall => ({
    id: String(i),
    levelId,
    a,
    b,
    bulge: 0,
    finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() },
  }))
  if (sides.length === 0) return null
  const ends = wallEnds(sides)

  return (
    <group position-y={base}>
      {sides.map((side) => (
        <group key={side.id} position={[side.a.x, 0, side.a.z]} rotation-y={wallRotationY(side)}>
          {boxesFor(side, [], height, ends.get(side.id)!).map(({ from, to, bottom, top }) => (
            <mesh key={from} position={[(from + to) / 2, (bottom + top) / 2, 0]} raycast={noRaycast}>
              <boxGeometry args={[to - from, top - bottom + GHOST_SWELL, WALL_THICKNESS + GHOST_SWELL]} />
              <meshBasicMaterial
                color={invalid ? COLOR_INVALID : COLOR_POP}
                transparent
                opacity={invalid ? INVALID_OPACITY : GHOST_OPACITY}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>
      ))}
      {/* zIndexRange keeps the label under the HUD. */}
      <Html
        position={[(start.x + end.x) / 2, height + LABEL_LIFT, (start.z + end.z) / 2]}
        center
        zIndexRange={[0, 0]}
        style={labelStyle}
      >
        {ghostLabel(kind, start, end)}
      </Html>
    </group>
  )
}

/** Mounted only while its tool is active, so a tool change drops any drag. */
export function DrawTool({ kind }: { kind: DrawKind }) {
  const [drag, setDrag] = useState<Drag | null>(null)
  // Events can outrun renders, so the handlers read the ref; the state is what is drawn.
  const current = useRef<Drag | null>(null)
  const marker = useRef<Mesh>(null)
  const { base } = useActiveLevel()
  const show = (next: Drag | null) => {
    current.current = next
    setDrag(next)
  }

  const pointer = useGroundPointer(base, {
    onDown: (point) => {
      const start = snapPoint(point)
      show({ start, end: start })
    },
    onMove: (point, event) => {
      const held = current.current
      if (!held) return
      // The release never reached us (the browser cancelled the pointer).
      if (!(event.buttons & 1)) return show(null)
      const end = dragEnd(kind, held.start, point, event.shiftKey)
      if (!samePoint(end, held.end)) show({ start: held.start, end })
    },
    // Also arrives with no drag in progress: after Esc, or a press that began elsewhere.
    onUp: (point, event) => {
      const held = current.current
      if (!held) return
      show(null)
      placeWalls(kind, {
        start: held.start,
        end: dragEnd(kind, held.start, point, event.shiftKey),
      })
    },
  })
  useToolKey('Escape', () => show(null))
  // A release that points above the horizon misses the ground, so onUp never
  // runs; the window hears it, after the canvas has had its turn.
  useEffect(() => {
    const release = (event: PointerEvent) => {
      const held = current.current
      if (event.button !== 0 || !held) return
      current.current = null
      setDrag(null)
      placeWalls(kind, held)
    }
    window.addEventListener('pointerup', release)
    return () => window.removeEventListener('pointerup', release)
  }, [kind])

  useFrame(() => {
    const dot = marker.current
    if (!dot) return
    const point = pointer.current
    dot.visible = point !== null
    if (!point) return
    const { x, z } = snapPoint(point)
    dot.position.set(x, base + MARKER_Y, z)
  })

  return (
    <>
      <mesh ref={marker} visible={false} raycast={noRaycast} renderOrder={1}>
        <sphereGeometry args={[MARKER_RADIUS, 16, 12]} />
        {/* Drawn over walls, so the grid point stays visible behind them. */}
        <meshBasicMaterial color={COLOR_POP} transparent depthTest={false} />
      </mesh>
      {drag ? <Ghost kind={kind} {...drag} /> : null}
    </>
  )
}
