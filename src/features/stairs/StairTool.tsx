// The stair tool: a click sets the foot, the pointer then picks the way it climbs, and a second click places it.
// Mounted only while the tool is active, and afresh on every level, so a foot never carries over to another.
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { COLOR_POP } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { bottomOf, currentLevel, stairRise, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { useSnapRadius } from '../snapping'
import { StairParts } from './StairMeshes'
import { placeStair } from './stairEdit'
import { withStanding } from './landing'
import { dirToward, fitAt, snapStairFoot, stairProblem } from './stairRules'
import { newStairShape, useStairSettings } from './stairSettings'
import { clickSlop, tapAllowed } from '../../core/pointer'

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
}

export function StairTool() {
  const { id: levelId, base } = useActiveLevel()
  const settings = useStairSettings()
  const width = settings.width
  const shape = newStairShape(settings)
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
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      if (!foot) {
        lastDir.current = 0
        setFoot(snapStairFoot(useHouse.getState().doc, point))
        return
      }
      // From the click's own point, not the ghost, which is a frame behind.
      const dir = dirToward(foot, point, lastDir.current)
      const now = useStairSettings.getState()
      const choices = { levelId: currentLevel().id, dir, width: now.width, ...newStairShape(now) }
      // Fitted to the walls it lands beside (SPEC v11 Q11); v12: a gap too narrow leaves it as it is.
      const fitted = fitAt(useHouse.getState().doc, choices.levelId, foot, dir, choices.width, radiusAt(point.x, base, point.z), event.nativeEvent.ctrlKey, choices)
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
      // The ghost shows the stair as a click would place it: fitted, or as drawn.
      const fitted = fitAt(useHouse.getState().doc, levelId, foot, lastDir.current, width, radiusAt(point.x, base, point.z), ctrlKey.current, shape)
      const shownAs = fitted ?? { at: foot, width }
      next = { at: shownAs.at, dir: lastDir.current, width: shownAs.width }
    } else if (point) {
      next = { at: snapStairFoot(useHouse.getState().doc, point), dir: null, width }
    }
    const last = shown.current
    if (
      next === null
        ? last === null
        : last !== null && last.dir === next.dir && last.width === next.width && last.at.x === next.at.x && last.at.z === next.at.z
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
    ...shape,
  }
  // The real shape: an L, U or spiral as it would stand, with the rise and bottom a click would give it (v13).
  const placed = withStanding(doc, stair)
  return (
    <StairParts
      stair={stair}
      height={stairRise(doc, placed)}
      base={base + bottomOf(placed)}
      look={stairProblem(doc, placed) ? 'invalid' : 'ghost'}
    />
  )
}
