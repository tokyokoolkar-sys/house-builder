// The stair tool (SPEC v55 rules 21 to 24): a whole stair stands under the pointer as a click would leave it. Press where it
// starts and drag the way it climbs, or only press: letting go places it, and once it is drawn the hand is empty again. With
// Shift held the tool stays for the next one. Mounted only while the tool is active, and afresh on every level.
import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { bottomOf, stairRise, useActiveLevel } from '../../core/levels'
import { snapsOff } from '../../core/noSnap'
import { fromFinger, tapAllowed } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { HouseDoc, Id, Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { SceneLabel } from '../../scene/SceneLabel'
import { useSnapRadius } from '../snapping'
import { openSides } from './openSides'
import { pastClickSlop } from './stairDrag'
import { StairParts } from './StairMeshes'
import { placeStair } from './stairEdit'
import { dirToward, fitAt, snapStairFoot, stairProblem, wayAlongWall } from './stairRules'
import { newStair, newStairShape, useStairSettings, type StairSettings } from './stairSettings'

type Way = Stair['dir']

// Kept from one level to the next, which mounts the tool anew: the way the last stair climbed, the way R chose, and the
// stairs placed with Shift held. The last two are for as long as the tool is in the hand.
let lastWay: Way = 0
let chosenWay: Way | null = null
let placed: Id[] = []

/** Leaving the tool for Select has the stairs it placed selected, those that are still there (rule 23). */
function putDown(): void {
  const { tool, setSelected } = useUI.getState()
  if (tool === 'stair') return
  const { stairs } = useHouse.getState().doc
  const there = placed.filter((id) => stairs[id])
  placed = []
  chosenWay = null
  if (tool === 'select' && there.length > 0) setSelected(there.map((id) => ({ kind: 'stair', id })))
}

/** A press that has not been let go: where its stair starts, where the pointer is, and the way the stair climbs. */
interface Press {
  from: Vec2
  to: Vec2
  client: { x: number; y: number }
  /** the pointer has left the click's slop, so the drag picks the way */
  dragged: boolean
  way: Way
}

/** The stair a click at `point` places, climbing this way: on the grid, fitted to the walls it lands beside (SPEC v11 Q11). */
function stairAt(doc: HouseDoc, settings: StairSettings, levelId: Id, point: Vec2, dir: Way, radius: number, ctrlKey: boolean): Stair {
  const at = snapStairFoot(doc, point)
  const fitted = fitAt(doc, levelId, at, dir, settings.width, radius, ctrlKey, newStairShape(settings))
  return newStair(doc, { id: 'ghost', levelId, at, dir, width: settings.width, ...fitted }, settings)
}

/** What stands under the pointer: the stair, and why it cannot stand there, with where the pointer is to say it. */
interface Ghost {
  stair: Stair
  problem: string | null
  point: Vec2
}

export function StairTool() {
  const { id: levelId, base } = useActiveLevel()
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const press = useRef<Press | null>(null)
  /** the way the stair shown climbs, which R turns on from */
  const way = useRef<Way>(lastWay)
  /** a finger has no hover: once it lifts nothing is shown until the next press */
  const lifted = useRef(false)
  // Ctrl is read from the last pointer move, for the hover, which runs per frame with no event of its own.
  const ctrlKey = useRef(false)
  const seen = useRef<readonly unknown[]>([])
  /**
   * The pictures begun since the stair was placed that empties the hand; null while none has. Leaving the tool draws the whole
   * house anew, so that it can be picked, which in one picture with the stair held the first after a loading up for 60 ms.
   */
  const leaving = useRef<number | null>(null)
  const radiusAt = useSnapRadius()

  /** The way a stair at the pointer climbs before any drag: as R chose, else along the wall near it. */
  const wayAt = (point: Vec2): Way => {
    const { doc } = useHouse.getState()
    return chosenWay ?? wayAlongWall(doc, levelId, snapStairFoot(doc, point), lastWay)
  }
  const standing = (point: Vec2, dir: Way) =>
    stairAt(useHouse.getState().doc, useStairSettings.getState(), levelId, point, dir, radiusAt(point.x, base, point.z), ctrlKey.current)

  /** Places what the press shows; nothing where it cannot stand, and the tool stays (rule 24). */
  const letGo = (shiftKey: boolean) => {
    const held = press.current
    press.current = null
    if (!held) return
    const id = placeStair(standing(held.from, held.way))
    if (!id) return
    lastWay = held.way
    placed.push(id)
    if (shiftKey) return
    leaving.current = 0
    // It would stand in the stair just placed.
    setGhost(null)
  }
  const leave = useCallback(() => {
    if (leaving.current === null) return
    leaving.current = null
    // Another that was taken meanwhile stays.
    if (useUI.getState().tool === 'stair') useUI.getState().setTool('select')
  }, [])
  const latest = useRef(letGo)
  useEffect(() => {
    latest.current = letGo
  })
  // On the window, so a release anywhere ends the drag, even above the horizon. A press let go where it was made is
  // the click's to finish: the click would otherwise land on the Select tool and drop the selection.
  const released = useCallback((event: PointerEvent) => {
    const held = press.current
    if (!held || event.button !== 0) return
    lifted.current = fromFinger(event)
    if (!tapAllowed(event)) press.current = null
    else if (pastClickSlop(held.client, event)) latest.current(event.shiftKey)
  }, [])
  // v20 rule 2: a second finger landing gives the press up.
  const cancelled = useCallback(() => void (press.current = null), [])
  useEffect(() => {
    // A press or a key that comes before the next picture finds the hand empty; a hidden page draws none.
    const early = ['pointerdown', 'keydown', 'visibilitychange'] as const
    for (const type of early) window.addEventListener(type, leave, true)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    return () => {
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      for (const type of early) window.removeEventListener(type, leave, true)
      leave()
      putDown()
    }
  }, [released, cancelled, leave])

  const pointer = useGroundPointer(base, {
    onDown: (point, event) => {
      if (!tapAllowed(event) || leaving.current !== null) return
      lifted.current = false
      ctrlKey.current = event.nativeEvent.ctrlKey
      press.current = { from: point, to: point, client: { x: event.clientX, y: event.clientY }, dragged: false, way: wayAt(point) }
    },
    onMove: (point, event) => {
      ctrlKey.current = event.nativeEvent.ctrlKey
      if (!fromFinger(event)) lifted.current = false
      const held = press.current
      if (!held) return
      // The button is no longer down, so the release went unseen: give the press up.
      if (!(event.buttons & 1)) return void (press.current = null)
      held.to = point
      held.dragged ||= pastClickSlop(held.client, event)
      if (held.dragged) held.way = dirToward(held.from, point, held.way)
    },
    onClick: (_point, event) => {
      if (tapAllowed(event)) letGo(event.nativeEvent.shiftKey)
    },
  })
  useToolKey('Escape', () => {
    if (!press.current) return false
    press.current = null
    return true
  })
  // Rule 21: from then on it keeps that way, until the tool is left. A drag picks the way itself (rule 22): R does nothing then.
  useToolKey('R', () => {
    if (press.current?.dragged) return true
    chosenWay = (((press.current?.way ?? way.current) + 1) % 4) as Way
    if (press.current) press.current.way = chosenWay
    return true
  })

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the ghost where the pointer was last seen.
  useFrame(() => {
    if (leaving.current !== null) {
      // The first picture has the stair in it; as the second begins, that one is drawn.
      if (leaving.current++ > 0) leave()
      return
    }
    const held = press.current
    const point = held?.to ?? (lifted.current || useUI.getState().pointerWorld === null ? null : pointer.current)
    const inputs = [point?.x, point?.z, held?.from, held?.way, chosenWay, ctrlKey.current, snapsOff(), useHouse.getState().doc, useStairSettings.getState()]
    if (inputs.every((value, i) => value === seen.current[i]) && seen.current.length > 0) return
    seen.current = inputs
    if (!point) return setGhost(null)
    way.current = held?.way ?? wayAt(point)
    const stair = standing(held?.from ?? point, way.current)
    const problem = stairProblem(useHouse.getState().doc, stair)
    setGhost((last) => (last && !problem && !last.problem && JSON.stringify(last.stair) === JSON.stringify(stair) ? last : { stair, problem, point }))
  })

  return ghost ? <StairGhost {...ghost} base={base} /> : null
}

function StairGhost({ stair, problem, point, base }: Ghost & { base: number }) {
  const doc = useHouse((s) => s.doc)
  const open = useMemo(() => openSides(doc, stair), [doc, stair])
  return (
    <>
      <StairParts stair={stair} open={open} height={stairRise(doc, stair)} base={base + bottomOf(stair)} look={problem ? 'invalid' : 'ghost'} />
      {problem ? (
        <SceneLabel at={[point.x, base, point.z]} beside>
          {problem}
        </SceneLabel>
      ) : null}
    </>
  )
}
