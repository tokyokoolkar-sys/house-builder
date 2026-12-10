// The push arrow (SPEC v10 Q16): one white arrow at an outline's centre, pointing out of its face. Dragged out it
// makes a solid, in a cut; it rides on the solid's end while held. Its numbers are in push.ts.
import { useEffect, useRef } from 'react'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import type { Point3 } from '../../scene/arrowMath'
import { setCutDragging } from './cut/cutStore'
import { pushed, pushLabel, pushRule, type OnWall } from './push'

export interface PushArrowProps {
  /** the outline's centre, on its face, in world metres */
  centre: Point3
  /** unit, out of the face */
  out: Point3
  /** the value the prism stands at now: 0 for an outline not pushed yet, else its signed depth (push.ts) */
  value: number
  /** false for a prism on no wall, which a cut cannot go through */
  onWall: OnWall
  /** every new value while held */
  onDrag: (value: number) => void
  /**
   * On letting go: the value, or null when nothing changed or the drag was given up. `released` tells the two
   * nulls apart: true when the button was let go (at the value it started from), false for Escape, a lost pointer,
   * or the house changing under the drag.
   */
  onEnd: (value: number | null, released: boolean) => void
  /** the undo step's name */
  label: string
  /** the value being dragged, while held: where the arrow is drawn */
  held: number | null
}

export function PushArrow({ centre, out, value, onWall, onDrag, onEnd, label, held }: PushArrowProps) {
  const dragging = useRef(false)
  const releasing = useRef(false)
  // A let-go button is told apart from a drag given up, which ends the arrow's drag with the same null. Heard in the
  // capture phase, so before the arrow's own release, and kept until the next press.
  useEffect(() => {
    const up = (event: PointerEvent) => {
      if (event.button === 0) releasing.current = true
    }
    const down = () => void (releasing.current = false)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointerdown', down, true)
    return () => {
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointerdown', down, true)
    }
  }, [])
  // A drag cut short by an unmount still tells the cuts it is over.
  useEffect(
    () => () => {
      if (dragging.current) setCutDragging(false)
    },
    [],
  )

  // On a solid's end, out of the face; a cut's arrow stays on the face.
  const reach = Math.max(0, held ?? value)
  return (
    <ArrowHandle
      name="push"
      at={{ x: centre.x + out.x * reach, y: centre.y + out.y * reach, z: centre.z + out.z * reach }}
      direction={out}
      gapPx={HANDLE_GAP_PX}
      value={value}
      rule={pushRule(onWall)}
      format={(next) => pushLabel(pushed(next, onWall))}
      onDrag={(next) => {
        if (!dragging.current) setCutDragging(true)
        dragging.current = true
        onDrag(next)
      }}
      onEnd={(next) => {
        const dragged = dragging.current
        if (dragged) setCutDragging(false)
        dragging.current = false
        // A click on the arrow that never moved it is no push to nothing.
        onEnd(next, dragged && releasing.current)
        releasing.current = false
      }}
      label={label}
    />
  )
}
