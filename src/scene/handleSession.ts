// The session of a handle one presses and drags (SPEC v7 Q1, Q5): press, preview, one commit on release, nothing on Escape,
// a lost pointer or an unmount. Every such handle holds one of these; what it reads and changes is the handle's own.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { clickSlop } from '../core/pointer'
import { useHouse } from '../core/store'
import { useToolKey } from '../core/toolKeys'
import type { HouseDoc } from '../core/types'

type Pointer = ThreeEvent<PointerEvent>

export interface HandleDrag<Held> {
  /** What a press takes hold of, kept until the end; null when it takes hold of nothing. */
  begin: (press: Pointer) => Held | null
  /** Every move past the click slop. */
  move: (held: Held, event: Pointer) => void
  /** The end: `kept` on a release over the house the drag began on, false when it was abandoned. */
  end: (held: Held, kept: boolean) => void
}

interface Session<Held> {
  held: Held
  end: (commit: boolean) => void
  from: { x: number; y: number }
  moved: boolean
  /** the house the drag began on: if it changes (an undo, say), the drag no longer means what it did */
  doc: HouseDoc
}

/** The pointer handlers of the mesh that takes the press. */
export interface HandleEvents {
  onPointerDown: (event: Pointer) => void
  onPointerMove: (event: Pointer) => void
}

/**
 * Keeps the click a pull may end in from the scene. The handle need not be under the pointer by then: after Escape it goes back to
 * where it was, but until the next frame it is found where the drag had it, and what is behind it would be selected.
 */
export function keepClick(press: Pointer): void {
  const { target } = press.nativeEvent
  if (!(target instanceof EventTarget)) return
  // On the canvas: what listens there or in front of it (WalkRig, fingerGuards) hears it still, R3F on its wrapper does not.
  const stop = (click: Event) => click.stopPropagation()
  target.addEventListener('click', stop)
  // Not every drag ends in one, so it is the next press that ends this. On the window, where nothing takes it away first.
  window.addEventListener('pointerdown', () => target.removeEventListener('click', stop), { capture: true, once: true })
}

export function useHandleSession<Held>(drag: HandleDrag<Held>): HandleEvents {
  const session = useRef<Session<Held> | null>(null)
  // The latest callbacks, for a session that outlives the render that started it.
  const latest = useRef(drag)
  useLayoutEffect(() => {
    latest.current = drag
  })

  // Unmounting (deselect, tool switch, the object gone) abandons a drag.
  useEffect(() => () => session.current?.end(false), [])
  // Asked first, so that Select does not drop the selection with the drag.
  useToolKey(
    'Escape',
    () => {
      if (!session.current) return false
      session.current.end(false)
      return true
    },
    true,
  )

  const onPointerDown = (event: Pointer) => {
    // The other buttons belong to the camera.
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const held = latest.current.begin(event)
    if (held === null) return
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)

    const end = (commit: boolean) => {
      const current = session.current
      if (!current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId)
      // A press that neither moved nor was given up is a tap: its click is the handle's own (HandleCatch), and may be half of a double one.
      if (!commit || current.moved) keepClick(event)
      latest.current.end(current.held, commit && useHouse.getState().doc === current.doc)
    }
    // On the window, so a release anywhere ends the drag, even above the horizon.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { held, end, from: { x: event.clientX, y: event.clientY }, moved: false, doc: useHouse.getState().doc }
  }

  const onPointerMove = (event: Pointer) => {
    event.stopPropagation()
    const current = session.current
    if (!current) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return current.end(false)
    // Undone, loaded or changed some other way mid-drag: the value it began from may not be there any more.
    if (useHouse.getState().doc !== current.doc) return current.end(false)
    current.moved ||= Math.hypot(event.clientX - current.from.x, event.clientY - current.from.y) > clickSlop()
    if (current.moved) latest.current.move(current.held, event)
  }

  return { onPointerDown, onPointerMove }
}
