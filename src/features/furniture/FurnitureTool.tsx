// v18: the furniture tool (SPEC v18 rules 4 and 7): the kind picked in the strip follows the pointer on the active level's
// floor through the wall and corner snaps, R / Shift+R turn it a quarter, and a click places exactly what is shown, as
// one commit. Mounted only while the tool is active. v57: it is not shown over the one just placed until it is away from that.
import { useEffect } from 'react'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { clampToLot } from '../../core/lot'
import { snapsOff } from '../../core/noSnap'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Furniture, Id, Vec2 } from '../../core/types'
import { useGroundPointer } from '../../scene/groundPointer'
import { FurnitureGhost } from './FurnitureGhost'
import { useFurnitureGhost } from './furnitureGhostStore'
import { cameWithout, pieceToPlace } from './furnitureHand'
import { normalDeg } from './furnitureKinds'
import { snapWithTurn, type TurnMemory } from './furniturePlace'
import { useFurnitureTool } from './furnitureToolStore'
import { sayCapOnce } from '../catalog/capSaid'
import { clickSlop, fromFinger, tapAllowed } from '../../core/pointer'

/**
 * The tool's turn: `free` where no wall is in reach, `snap` the user's own turn from the facing a wall gives (kept
 * while the ghost stays against that wall). Both start at 0 each time the tool is picked.
 */
let free = 0
let snap: TurnMemory = { turnDeg: 0 }
let last: Vec2 | null = null
/** v52: the id of the piece the next click places: the ghost has it too, so a plant's ghost is the plant it places. */
let nextId = crypto.randomUUID()
/** the one just placed, while the pointer is still at it */
let justPlaced: Id | null = null

/** how near its middle counts as at it, metres, however large or small it is */
const [AT_LEAST, AT_MOST] = [0.15, 0.5]
/** Whether a piece there would stand in the one just placed; once it would not, that one is as any other. */
function atPlaced({ at, levelId }: Furniture): boolean {
  const placed = justPlaced === null ? undefined : useHouse.getState().doc.furniture[justPlaced]
  if (placed && placed.levelId === levelId && Math.hypot(at.x - placed.at.x, at.z - placed.at.z) < Math.max(AT_LEAST, Math.min(AT_MOST, placed.width / 2, placed.depth / 2))) return true
  justPlaced = null
  return false
}
// The tool key route carries no Shift; the press itself does, and it is seen here before the keyboard handles R.
let shiftHeld = false
const noteShift = (event: KeyboardEvent) => void (shiftHeld = event.shiftKey)

/** The piece a click at `point` places right now, and the turn memory as it stands there. */
function ghostAt(point: Vec2) {
  const kind = useFurnitureTool.getState().picked
  if (!kind) return null
  const levelId = currentLevel().id
  const { doc } = useHouse.getState()
  // As large as it will be, which is not always as its kind comes.
  const piece = pieceToPlace(doc, kind, clampToLot(doc, point), levelId, free, nextId)
  const { placed, memory } = snapWithTurn(doc, levelId, kind, piece.at, free, snap, undefined, piece, useFurnitureGhost.getState().ghost?.rotationDeg)
  snap = memory
  return { ...piece, at: clampToLot(doc, placed.at), rotationDeg: placed.rotationDeg }
}

function showGhost(point: Vec2 | null): void {
  last = point
  const ghost = point && ghostAt(point)
  useFurnitureGhost.setState({ ghost: ghost && !atPlaced(ghost) ? ghost : null })
}

/** Places the piece a click at `point` places: exactly the ghost there, as one commit. */
function placeAt(point: Vec2): boolean {
  const piece = ghostAt(point)
  // The second click of a double one: the first has placed it.
  if (!piece || atPlaced(piece)) return false
  useHouse.getState().commit('Place furniture', (draft) => void (draft.furniture[piece.id] = piece))
  justPlaced = piece.id
  nextId = crypto.randomUUID()
  if (cameWithout(piece)) sayCapOnce()
  return true
}

/** v20 rule 7: where a finger pressed on the floor, until it lifts. */
let pressed: { x: number; y: number } | null = null

export function FurnitureTool() {
  const active = useActiveLevel()
  const picked = useFurnitureTool((s) => s.picked)
  const shape = useFurnitureTool((s) => (s.picked ? s.shapes[s.picked] : undefined))
  const used = useFurnitureTool((s) => s.used)
  useEffect(() => {
    free = 0
    snap = { turnDeg: 0 }
    justPlaced = null
    window.addEventListener('keydown', noteShift, true)
    return () => {
      window.removeEventListener('keydown', noteShift, true)
      showGhost(null)
    }
  }, [])
  // A new kind, or a plant's new shape, is shown at once where the pointer is; none picked, no ghost.
  useEffect(() => showGhost(picked ? last : null), [picked, shape, used])
  // R turns the ghost right a quarter, Shift+R left: from the snap's facing while it is against a wall.
  useToolKey('R', () => {
    if (!useFurnitureTool.getState().picked) return false
    const step = shiftHeld ? -90 : 90
    if (snap.back) snap = { ...snap, turnDeg: normalDeg(snap.turnDeg + step) }
    else free = normalDeg(free + step)
    // v56: with Alt held it stands turned as it is shown, whatever a wall would have it.
    const { ghost } = useFurnitureGhost.getState()
    if (snapsOff() && ghost) useFurnitureGhost.setState({ ghost: { ...ghost, rotationDeg: normalDeg(ghost.rotationDeg + step) } })
    if (last) showGhost(last)
    return true
  })
  const pointer = useGroundPointer(active.base, {
    onMove: (point) => showGhost(point),
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      const placed = placeAt(point)
      // A finger has no hover: placed or not, nothing is shown until it presses again.
      if (fromFinger(event)) showGhost(null)
      else if (placed) showGhost(point)
    },
    // v20 rule 7: a finger has no hover, so its ghost shows from the press and follows the finger; a drag places on
    // release, where the finger lifts (a tap places with its click, as a mouse's does).
    onDown: (point, event) => {
      if (!fromFinger(event)) return
      pressed = { x: event.clientX, y: event.clientY }
      showGhost(point)
    },
    onUp: (point, event) => {
      const from = pressed
      pressed = null
      if (!from || !fromFinger(event)) return
      const dragged = Math.hypot(event.clientX - from.x, event.clientY - from.y) > clickSlop()
      if (dragged && tapAllowed(event)) placeAt(point)
      // Once a finger lifts nothing stays shown, whether it placed or not (as for openings and groups).
      showGhost(null)
    },
  })
  return picked ? <FurnitureGhost pointer={pointer} /> : null
}
