// Selecting several objects and moving them together (SPEC v8 Q11–Q15): Shift-click, the box,
// sliding the group and the turning ring (v57: without Edit mode too). The rules are in group/gestures;
// this wires them to the pointer and draws what they say.
import { useThree } from '@react-three/fiber'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { COLOR_POP } from '../core/constants'
import { rotateGroup, usePlacing } from '../core/groupActions'
import { useHouse } from '../core/store'
import { giveUpDrags } from '../core/pointer'
import { useToolKey } from '../core/toolKeys'
import { useUI } from '../core/ui'
import { useColumnDrag } from '../features/columns/columnDrag'
import { useFurnitureDrag } from '../features/furniture/furnitureDrag'
import { useFurnitureSizing } from '../features/furniture/furnitureSizing'
import { normalDeg } from '../features/furniture/furnitureKinds'
import { useDormerPlacing } from '../features/roofs/dormerEdit'
import { useHeldDormer } from '../features/roofs/heldDormer'
import { useStairDrag } from '../features/stairs/stairDrag'
import { createGestures, turningRing, useGroupDrag, type Gestures, type Pointer } from './group/gestures'
import { isAway, type Rect } from './group/math'
import { TurnRing, type RingAngle } from './group/TurnRing'
import { createView } from './group/view'
import { GroupGhost } from './GroupGhost'

const pointerOf = (event: PointerEvent): Pointer => ({
  x: event.clientX,
  y: event.clientY,
  button: event.button,
  buttons: event.buttons,
  shiftKey: event.shiftKey,
  timeStamp: event.timeStamp,
  isPrimary: event.isPrimary,
})

/** The selection box is a plain DOM rectangle over the page, in the pointer's own coordinates. */
function showBox(): () => void {
  const box = document.createElement('div')
  box.style.cssText = `position:fixed;display:none;pointer-events:none;border:1.5px solid ${COLOR_POP};background:${COLOR_POP}22`
  document.body.append(box)
  const draw = (rect: Rect | null) => {
    box.style.display = rect ? 'block' : 'none'
    if (!rect) return
    box.style.left = `${rect.left}px`
    box.style.top = `${rect.top}px`
    box.style.width = `${rect.right - rect.left}px`
    box.style.height = `${rect.bottom - rect.top}px`
  }
  const stop = useGroupDrag.subscribe((state) => draw(state.box))
  return () => {
    stop()
    box.remove()
  }
}

function useGestures() {
  const get = useThree((s) => s.get)
  const canvas = useThree((s) => s.gl.domElement)
  // R3F listens on the wrapper it is connected to. Capturing there runs before its own listeners.
  const element = useThree((s) => (s.events.connected as HTMLElement | undefined) ?? s.gl.domElement)
  const gestures = useRef<Gestures | null>(null)

  useEffect(() => {
    // The app's test renders this in node, with no page to listen to.
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    const own = createGestures(createView(get, () => canvas.getBoundingClientRect()))
    gestures.current = own
    const down = (event: PointerEvent) => {
      // A label floating over the canvas is not the scene.
      if (event.target !== canvas && event.target !== element) return
      if (own.down(pointerOf(event))) event.stopPropagation()
    }
    const turning = () => useGroupDrag.getState().drag?.kind === 'turn'
    let givingUp = false
    // A move or release can land anywhere once a drag is under way, so these are on the window.
    const move = (event: PointerEvent) => {
      const before = turning()
      if (own.move(pointerOf(event))) event.stopPropagation()
      if (before || !turning()) return
      // v57: the press went on to what lies under the ring, which must not go along with it now.
      givingUp = true
      giveUpDrags(event.pointerId)
      givingUp = false
    }
    const hover = (event: PointerEvent) => own.hover(pointerOf(event))
    // The release goes on to everyone: the camera and R3F have to see their pointer end.
    const up = (event: PointerEvent) => own.up(pointerOf(event))
    const click = (event: MouseEvent) => {
      if (own.click()) event.stopPropagation()
    }
    const lost = () => {
      if (!givingUp) own.cancel()
    }
    element.addEventListener('pointerdown', down, true)
    element.addEventListener('pointermove', hover, true)
    element.addEventListener('click', click, true)
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', lost, true)
    window.addEventListener('blur', lost)
    const hideBox = showBox()
    return () => {
      element.removeEventListener('pointerdown', down, true)
      element.removeEventListener('pointermove', hover, true)
      element.removeEventListener('click', click, true)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', lost, true)
      window.removeEventListener('blur', lost)
      hideBox()
      own.dispose()
      gestures.current = null
    }
  }, [get, canvas, element])

  // The select tool's own Escape also clears the selection.
  useToolKey('Escape', () => gestures.current?.cancel() ?? false)
  // v57: a turn is asked first, as every handle is, so that the ring's selection stays when it is given up.
  useToolKey('Escape', () => useGroupDrag.getState().drag?.kind === 'turn' && gestures.current?.cancel(), true)
}

/** What the turning ring follows. */
function subscribeToRing(changed: () => void): () => void {
  const stops = [useUI.subscribe(changed), useHouse.subscribe(changed), usePlacing.subscribe(changed), useHeldDormer.subscribe(changed), useDormerPlacing.subscribe(changed)]
  return () => stops.forEach((stop) => stop())
}

/** v57 (SPEC v57 rule 14): the angle of what is selected, which only a piece or a plant alone has; the rest are turned by so much. */
function useOwnAngle(): RingAngle | undefined {
  const id = useUI(({ selected }) => (selected.length === 1 && selected[0].kind === 'furniture' ? selected[0].id : null))
  const now = useHouse(({ doc }) => (id === null ? undefined : doc.furniture[id]?.rotationDeg))
  return now === undefined ? undefined : { now, stored: normalDeg, onTurn: (degrees) => rotateGroup((degrees * Math.PI) / 180) }
}

export function GroupLayer() {
  useGestures()
  const drag = useGroupDrag((s) => s.drag)
  const lit = useGroupDrag((s) => s.ringHover)
  const ring = useSyncExternalStore(subscribeToRing, turningRing)
  const angle = useOwnAngle()
  // v57: a column, a stair or a piece of furniture carried off or changed by its own drag is shown elsewhere; the ring is there again
  // once it stands. A press alone changes nothing, or every click on the thing would make the ring flicker.
  const column = useColumnDrag(({ drag }) => drag !== null && (!drag.grip || isAway(drag.column, drag.doc.columns[drag.id])))
  const stair = useStairDrag(({ drag }) => drag !== null && (!!drag.arrow || isAway(drag.stair, drag.doc.stairs[drag.stair.id])))
  const furniture = useFurnitureDrag(({ drag }) => drag !== null && isAway(drag.piece, drag.doc.furniture[drag.id]))
  const sized = useFurnitureSizing((s) => s.sized !== null)
  const carried = column || stair || furniture || sized
  // While the group slides, the ring goes along with the ghost.
  const offset = drag?.placement.offset
  const shown = ring && offset ? { ...ring, centre: { x: ring.centre.x + offset.x, z: ring.centre.z + offset.z } } : ring
  return (
    <>
      {drag ? <GroupGhost clip={drag.clip} placement={drag.placement} invalid={drag.invalid} landed={drag.landed} replaces /> : null}
      {shown && !carried ? <TurnRing thin ring={shown} lit={lit} degrees={drag?.kind === 'turn' ? drag.degrees : null} angle={angle} /> : null}
    </>
  )
}
