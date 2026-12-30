// The shape tool (SPEC v10 Q5, Q6, Q13, Q15): a click places the shape in the hand, a Cut box over a wall drops into
// it, and the knife draws on wall faces, v50: floors and flat roofs. v57: what a click would place is drawn as itself, red and with the reason
// where it cannot stand, and not over the one just placed until the pointer is away from that. Escape gives up a knife outline; else it
// empties the hand, which is the bar's. Mounted only while the tool is active.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Ray, Vector3 } from 'three'
import { useActiveLevel } from '../../core/levels'
import { onLot } from '../../core/lot'
import { OFF_LOT } from '../../core/pullEdge'
import { shapeStep, snapToGrid } from '../../core/snap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { FreeShape, Id, ShapeMode, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { SceneLabel } from '../../scene/SceneLabel'
import { sayCapOnce } from '../catalog/capSaid'
import { clearSnapMark, snapPlanPoint, useClosingReach, useSnapRadius } from '../snapping'
import { useWallPointer } from '../walls/wallPointer'
import type { WallHit } from '../walls/wallMath'
import { KnifeTool } from './knife/KnifeTool'
import { knifeBackspace, knifeClick, knifeEnter, knifeEscape, knifeHover, resetKnife, useKnife } from './knife/knifeStore'
import { WaitingShape } from './WaitingShape'
import { rememberPreset, shapeCameWithout, shapeToPlace, usedOf } from './shapeHand'
import { addShape } from './shapeRules'
import { useShapeTool, type ShapeToolKind } from './shapeToolStore'
import { wallPresetShape, wallSnapBox } from './wallSnap'
import { clickSlop, tapAllowed } from '../../core/pointer'

/** the one the next click places: what is shown is that very shape */
let nextId: Id = crypto.randomUUID()
/** the one just placed, while the pointer is still at it */
let justPlaced: Id | null = null

/** how near its middle counts as at it, metres, however large or small it is */
const [AT_LEAST, AT_MOST] = [0.15, 0.5]
/** over the top of the one that waits, where the reason stands */
const LABEL_LIFT = 0.3

/** Where the pointer is: over a wall of the active level (`y` from its floor), or over the ground, and its ray. */
interface Sample {
  hit: WallHit | null
  ground: Vec2 | null
  ray: Ray
  /** Ctrl held: no object snap; left out, the last pointer move's */
  ctrlKey?: boolean
}

interface Ghost {
  shape: FreeShape
  /** why it cannot stand there */
  refused: string | null
}

/** Whether a shape there would stand in the one just placed; once it would not, that one is as any other. */
function atPlaced({ at, lift, size, levelId }: FreeShape): boolean {
  const { shapes } = useHouse.getState().doc
  const placed = justPlaced !== null && Object.hasOwn(shapes, justPlaced) ? shapes[justPlaced] : undefined
  const near = Math.max(AT_LEAST, Math.min(AT_MOST, size.x / 2))
  if (placed && placed.levelId === levelId && Math.hypot(at.x - placed.at.x, lift - placed.lift, at.z - placed.at.z) < near) return true
  justPlaced = null
  return false
}

/** Only a Cut box drops into a wall; solids and the other kinds never snap to one (SPEC v10 Q13). */
const snapsIntoWalls = (kind: ShapeToolKind, mode: ShapeMode) => kind === 'box' && mode === 'cut'

/** The shape a click at `sample` places, where `standAt` says it stands; a niche and a shelf only on a wall. */
function placing(sample: Sample, levelId: Id, standAt: (sample: Sample) => Vec2 | null): Ghost | null {
  const { doc } = useHouse.getState()
  const { kind, mode, preset } = useShapeTool.getState()
  if (preset) {
    const shape = sample.hit && wallPresetShape(doc, sample.hit, nextId, preset, usedOf(doc, preset))
    return shape && { shape, refused: null }
  }
  if (kind === 'knife') return null
  if (sample.hit && snapsIntoWalls(kind, mode)) {
    const box = wallSnapBox(doc, sample.hit, nextId, shapeStep(), usedOf(doc, kind))
    return box && { shape: box, refused: null }
  }
  const at = standAt(sample)
  return at && { shape: shapeToPlace(doc, nextId, levelId, kind, mode, at), refused: onLot(doc, at) ? null : OFF_LOT }
}

export function ShapeTool() {
  // Shapes stand on the active level: its floor is the plane the tool works on.
  const active = useActiveLevel()
  const kind = useShapeTool((s) => (s.preset ? null : s.kind))
  const camera = useThree((s) => s.camera)
  const radiusAt = useSnapRadius()
  const reachAt = useClosingReach()
  // The last pointer move's Ctrl: a wall's hover reports no event of its own.
  const ctrl = useRef(false)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  // The handlers read the ghost shown last, so that a move to the same snapped spot re-renders nothing.
  const shown = useRef<Ghost | null>(null)
  const show = (next: Ghost | null) => {
    // No ghost, no marker: the snap marker shows only where a click would catch.
    if (!next) clearSnapMark()
    const same = next && shown.current && next.refused === shown.current.refused && JSON.stringify(next.shape) === JSON.stringify(shown.current.shape)
    if (same || (!next && !shown.current)) return
    shown.current = next
    setGhost(next)
  }

  // Another kind, another way to draw (v50), another level, a house changed under it (an undo, say) or leaving the tool drops a half-drawn
  // outline: its points were measured on the face as it was.
  const doc = useHouse((s) => s.doc)
  const draw = useShapeTool((s) => s.draw)
  useEffect(() => resetKnife, [kind, draw, active.id, doc])

  // Wall moves carry no ray: it is the camera's, through the point the pointer met the wall at.
  const rayTo = (hit: WallHit): Ray => {
    const from = camera.getWorldPosition(new Vector3())
    const to = new Vector3(hit.point.x, active.base + hit.y, hit.point.z)
    return new Ray(from, to.sub(from).normalize())
  }

  // Where a solid stands for this sample: the point the pointer met (a wall) or the ground, caught by an object, else
  // on the point grid. Over a wall, the solid stands where the pointer meets the wall, not on the floor behind it.
  const standAt = (sample: Sample): Vec2 | null => {
    const point = sample.hit?.point ?? sample.ground
    if (!point) return null
    const y = sample.hit ? active.base + sample.hit.y : active.base
    return snapPlanPoint({
      point,
      y,
      levelId: active.id,
      radius: radiusAt(point.x, y, point.z),
      ctrlKey: sample.ctrlKey ?? ctrl.current,
      profile: 'shapes',
      grid: (p) => snapToGrid(p, shapeStep()),
    })
  }

  const hover = (sample: Sample) => {
    if (useShapeTool.getState().kind === 'knife' && !useShapeTool.getState().preset) return knifeHover({ ...sample, reachAt })
    const next = placing(sample, active.id, standAt)
    show(next && !atPlaced(next.shape) ? next : null)
  }
  const click = (sample: Sample, travelled: number) => {
    if (travelled > clickSlop()) return
    const { kind: chosen, preset } = useShapeTool.getState()
    if (chosen === 'knife' && !preset) return knifeClick({ ...sample, reachAt })
    const next = placing(sample, active.id, standAt)
    // The second click of a double one: the first has placed it.
    if (!next || atPlaced(next.shape)) return
    if (next.refused) return useUI.getState().toast(next.refused)
    addShape(next.shape)
    if (preset) rememberPreset(nextId, preset)
    if (shapeCameWithout(next.shape, preset ?? (chosen as Exclude<ShapeToolKind, 'knife'>))) sayCapOnce()
    justPlaced = nextId
    nextId = crypto.randomUUID()
    show(null)
  }

  // Ctrl is read from every pointer move, so a hover over a wall (which reports no event) knows it too.
  useEffect(() => {
    const track = (event: PointerEvent) => {
      ctrl.current = event.ctrlKey
    }
    window.addEventListener('pointermove', track)
    return () => window.removeEventListener('pointermove', track)
  }, [])
  // The marker goes with the ghost: it clears when the tool is left.
  useEffect(() => {
    justPlaced = null
    return () => clearSnapMark()
  }, [])

  useGroundPointer(active.base, {
    onMove: (point, event) => hover({ hit: null, ground: point, ray: event.ray, ctrlKey: event.nativeEvent.ctrlKey }),
    // v20 rule 2: a touch a second finger joined was the camera's.
    onClick: (point, event) => tapAllowed(event) && click({ hit: null, ground: point, ray: event.ray, ctrlKey: event.nativeEvent.ctrlKey }, event.delta),
  })
  // Over a wall the walls take the pointer, so the ground does not hear it.
  useWallPointer(true, {
    onMove: (hit) => {
      if (hit) return hover({ hit, ground: null, ray: rayTo(hit) })
      // Off a wall onto the ground, the ground's move follows at once; off it onto nothing, the ghost goes.
      show(null)
      if (!useKnife.getState().outline) useKnife.setState({ cursor: null })
    },
    onClick: (hit, event) => tapAllowed(event) && click({ hit, ground: null, ray: event.ray }, event.delta),
  })

  // Moves stop at the HUD and off the canvas: there, nothing would be placed, so nothing is shown.
  useFrame(() => {
    if (useUI.getState().pointerWorld !== null) return
    show(null)
    if (useKnife.getState().cursor) useKnife.setState({ cursor: null })
  })

  useToolKey('Escape', knifeEscape)
  useToolKey('Enter', knifeEnter)
  useToolKey('Backspace', knifeBackspace)

  if (kind === 'knife') return <KnifeTool />
  if (!ghost) return null
  const { shape, refused } = ghost
  return (
    <>
      <WaitingShape shape={shape} invalid={refused !== null} />
      {refused ? <SceneLabel at={[shape.at.x, active.base + shape.size.y + LABEL_LIFT, shape.at.z]}>{refused}</SceneLabel> : null}
    </>
  )
}
