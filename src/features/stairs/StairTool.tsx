// The stair tool: a click sets the foot, the pointer then picks the way it climbs, and a second click places it.
// Mounted only while the tool is active, and afresh on every level, so a foot never carries over to another.
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { COLOR_POP } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { useSnapRadius } from '../snapping'
import { TOO_NARROW } from './fit'
import { StairParts } from './StairMeshes'
import { CLICK_SLOP_PX } from './stairDrag'
import { placeStair } from './stairEdit'
import { dirToward, fitAt, snapStairFoot, stairProblem } from './stairRules'
import { useStairSettings } from './stairSettings'

const GHOST_FINISH = DEFAULT_FINISH.stair()
const MARKER_RADIUS = 0.15
/** keeps the foot marker clear of the floor under it */
const MARKER_LIFT = 0.03
const noRaycast = () => null

/** What follows the pointer: the spot for a foot, or, once the foot is set, the stair climbing towards it. */
interface Ghost {
  at: Vec2
  dir: Stair['dir'] | null
  width: number
  /** the gap here is too narrow: a click would be refused */
  refused: boolean
}

export function StairTool() {
  const { id: levelId, base, climb: height } = useActiveLevel()
  const width = useStairSettings((s) => s.width)
  const doc = useHouse((s) => s.doc)
  const [foot, setFoot] = useState<Vec2 | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const shown = useRef<Ghost | null>(null)
  const lastDir = useRef<Stair['dir']>(0)
  const radiusAt = useSnapRadius()
  // Ctrl is read from the last pointer move, for the hover, which runs per frame with no event of its own.
  const ctrlKey = useRef(false)

  const pointer = useGroundPointer(base, {
    onMove: (_point, event) => {
      ctrlKey.current = event.nativeEvent.ctrlKey
    },
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      if (!foot) {
        lastDir.current = 0
        setFoot(snapStairFoot(point))
        return
      }
      // From the click's own point, not the ghost, which is a frame behind.
      const dir = dirToward(foot, point, lastDir.current)
      const choices = { levelId: currentLevel().id, dir, width: useStairSettings.getState().width }
      // Fitted to the walls it lands beside (SPEC v11 Q11); a gap too narrow for it places nothing, and says so.
      const fitted = fitAt(useHouse.getState().doc, choices.levelId, foot, dir, choices.width, radiusAt(point.x, base, point.z), event.nativeEvent.ctrlKey)
      if (fitted && 'error' in fitted) return useUI.getState().toast(TOO_NARROW)
      const placed = placeStair({
        ...choices,
        at: fitted?.at ?? foot,
        width: fitted?.width ?? choices.width,
        finish: DEFAULT_FINISH.stair(),
      })
      if (placed) setFoot(null)
    },
  })
  useToolKey('Escape', () => {
    if (!foot) return false
    setFoot(null)
    return true
  })

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the ghost where the pointer was last seen.
  useFrame(() => {
    const point = useUI.getState().pointerWorld === null ? null : pointer.current
    let next: Ghost | null = null
    if (point && foot) {
      lastDir.current = dirToward(foot, point, lastDir.current)
      // The ghost shows the stair as a click would place it: fitted, or as drawn if the gap is too narrow.
      const fitted = fitAt(useHouse.getState().doc, levelId, foot, lastDir.current, width, radiusAt(point.x, base, point.z), ctrlKey.current)
      const shownAs = fitted && !('error' in fitted) ? fitted : { at: foot, width }
      next = { at: shownAs.at, dir: lastDir.current, width: shownAs.width, refused: fitted !== null && 'error' in fitted }
    } else if (point) {
      next = { at: snapStairFoot(point), dir: null, width, refused: false }
    }
    const last = shown.current
    if (
      next === null
        ? last === null
        : last !== null && last.dir === next.dir && last.width === next.width && last.refused === next.refused && last.at.x === next.at.x && last.at.z === next.at.z
    ) {
      return
    }
    shown.current = next
    setGhost(next)
  })

  if (!ghost) return null
  if (ghost.dir === null) {
    return (
      <mesh position={[ghost.at.x, base + MARKER_LIFT, ghost.at.z]} rotation-x={-Math.PI / 2} raycast={noRaycast}>
        <circleGeometry args={[MARKER_RADIUS, 24]} />
        <meshBasicMaterial color={COLOR_POP} />
      </mesh>
    )
  }
  const stair: Stair = {
    id: 'ghost',
    levelId,
    at: ghost.at,
    dir: ghost.dir,
    width: ghost.width,
    finish: GHOST_FINISH,
  }
  return <StairParts stair={stair} height={height} base={base} look={ghost.refused || stairProblem(doc, stair) ? 'invalid' : 'ghost'} />
}
