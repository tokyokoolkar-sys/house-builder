// The shape tool (SPEC v10 Q5, Q6, Q13, Q15): a click places the card's 1 m shape, a Cut box over a wall drops into
// it, and the knife draws on wall faces, v50: floors and flat roofs. A faint ghost shows what a click would place. Escape gives up a knife
// outline, else leaves the tool. Mounted only while the tool is active.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Ray, Vector3 } from 'three'
import { useActiveLevel } from '../../core/levels'
import { onLot } from '../../core/lot'
import { shapeStep, snapToGrid } from '../../core/snap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { FreeShape, Id, ShapeMode, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, snapPlanPoint, useClosingReach, useSnapRadius } from '../snapping'
import { useWallPointer } from '../walls/wallPointer'
import type { WallHit } from '../walls/wallMath'
import { KnifeTool } from './knife/KnifeTool'
import { knifeBackspace, knifeClick, knifeEnter, knifeEscape, knifeHover, resetKnife, useKnife } from './knife/knifeStore'
import { ShapeGhost } from './ShapeGhost'
import { newShape, placeShape } from './shapeRules'
import { useShapeTool, type ShapeToolKind } from './shapeToolStore'
import { placeWallBox, placeWallPreset, wallPresetShape, wallSnapBox } from './wallSnap'
import { clickSlop, tapAllowed } from '../../core/pointer'

const GHOST_ID = 'shape-tool-ghost'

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
  refused: boolean
}

/** Only a Cut box drops into a wall; solids and the other kinds never snap to one (SPEC v10 Q13). */
const snapsIntoWalls = (kind: ShapeToolKind, mode: ShapeMode) => kind === 'box' && mode === 'cut'

/** The shape a click at `sample` would place, where `standAt` says it stands; refused off the lot. */
function placing(
  sample: Sample,
  levelId: Id,
  kind: Exclude<ShapeToolKind, 'knife'>,
  mode: ShapeMode,
  standAt: (sample: Sample) => Vec2 | null,
): Ghost | null {
  const { doc } = useHouse.getState()
  if (sample.hit && snapsIntoWalls(kind, mode)) {
    const box = wallSnapBox(doc, sample.hit, GHOST_ID, shapeStep())
    return box && { shape: box, refused: false }
  }
  const at = standAt(sample)
  return at && { shape: newShape(GHOST_ID, levelId, kind, mode, at), refused: !onLot(doc, at) }
}

export function ShapeTool() {
  // Shapes stand on the active level: its floor is the plane the tool works on.
  const active = useActiveLevel()
  const kind = useShapeTool((s) => s.kind)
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
    const tool = useShapeTool.getState()
    // v17: a preset is only placed on a wall's face, so it shows only over one.
    if (tool.preset) {
      const shape = sample.hit ? wallPresetShape(useHouse.getState().doc, sample.hit, GHOST_ID, tool.preset) : null
      return show(shape ? { shape, refused: false } : null)
    }
    if (tool.kind === 'knife') return knifeHover({ ...sample, reachAt })
    show(placing(sample, active.id, tool.kind, tool.mode, standAt))
  }
  const click = (sample: Sample, travelled: number) => {
    if (travelled > clickSlop()) return
    const { kind: chosen, mode, preset } = useShapeTool.getState()
    if (preset) {
      if (sample.hit) placeWallPreset(sample.hit, preset)
      return
    }
    if (chosen === 'knife') return knifeClick({ ...sample, reachAt })
    if (sample.hit && snapsIntoWalls(chosen, mode)) {
      placeWallBox(sample.hit)
      return
    }
    const at = standAt(sample)
    if (at && placeShape(at, chosen, mode)) clearSnapMark()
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
  useEffect(() => () => clearSnapMark(), [])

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

  useToolKey('Escape', () => {
    // A second Escape leaves the tool, as the first left the outline.
    if (!knifeEscape()) useUI.getState().setTool('select')
    return true
  })
  useToolKey('Enter', knifeEnter)
  useToolKey('Backspace', knifeBackspace)

  if (kind === 'knife') return <KnifeTool />
  return ghost ? <ShapeGhost shape={ghost.shape} invalid={ghost.refused} /> : null
}
