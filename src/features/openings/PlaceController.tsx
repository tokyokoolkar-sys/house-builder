// The placement tool over bare wall: a ghost follows the cursor, and a click places an opening.
// Openings report the same pointer through placeOpening.ts. Mounted only while the tool is active.
import { useEffect, useRef } from 'react'
import { clickSlop, fromFinger, tapAllowed } from '../../core/pointer'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useWallPointer } from '../walls'
import { hoverOpeningAt, placeOpeningAt } from './placeOpening'
import { useOpeningGhost } from './ghostStore'

export function PlaceController() {
  // v20 rule 7: where a finger pressed on a wall. A finger has no hover: its ghost shows from the press, follows the
  // finger, and a drag places on release (a tap places with its click, as a mouse's does).
  const pressed = useRef<{ x: number; y: number } | null>(null)
  useWallPointer(true, {
    onMove: (hit) => (hit ? hoverOpeningAt(hit.wallId, hit.along) : useOpeningGhost.getState().hide()),
    onClick: (hit, event) => {
      // A finger's drag was placed on release; a touch a second finger joined was the camera's.
      if (fromFinger(event) && (event.delta > clickSlop() || !tapAllowed(event))) return
      placeOpeningAt(hit.wallId, hit.along)
    },
    onDown: (hit, event) => {
      pressed.current = { x: event.clientX, y: event.clientY }
      hoverOpeningAt(hit.wallId, hit.along)
    },
    onUp: (hit, event) => {
      const from = pressed.current
      pressed.current = null
      if (!from || !tapAllowed(event) || Math.hypot(event.clientX - from.x, event.clientY - from.y) <= clickSlop()) return
      placeOpeningAt(hit.wallId, hit.along)
    },
    // v44 (SPEC v44 E1): any shown level's walls.
  }, { anyLevel: true })

  // Once a finger lifts, wherever it lifts, nothing stays shown: a finger has no hover to show it at.
  useEffect(() => {
    const lifted = (event: PointerEvent) => {
      if (!fromFinger(event)) return
      pressed.current = null
      useOpeningGhost.getState().hide()
    }
    window.addEventListener('pointerup', lifted)
    window.addEventListener('pointercancel', lifted)
    return () => {
      window.removeEventListener('pointerup', lifted)
      window.removeEventListener('pointercancel', lifted)
    }
  }, [])

  useToolKey('R', () => {
    useUI.getState().toggleOpeningFlip()
    return true
  })

  return null
}
