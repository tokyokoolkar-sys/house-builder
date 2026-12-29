// The push arrow (SPEC v10 Q16): one white arrow at an outline's centre, pointing out of its face. Dragged out it
// makes a solid, in a cut; it rides on the solid's end while held. Its numbers are in push.ts.
import { useEffect, useRef } from 'react'
import { ArrowHandle, HANDLE_GAP_PX } from '../../scene/ArrowHandle'
import type { Point3, ValueRule } from '../../scene/arrowMath'
import { ALWAYS, type HandleCrowd } from '../../scene/handleCrowd'
import { sizeText } from '../../scene/typedSize'
import { setCutDragging } from './cut/cutStore'
import { pushed, pushLabel, pushRule, type CutInto } from './push'

export interface PushArrowProps {
  /** the outline's centre, on its face, in world metres */
  centre: Point3
  /** unit, the way the prism stands out of the face */
  out: Point3
  /** v50: how much further out than its value the prism's end is over the centre (an upright solid's on a slope) */
  rise?: number
  /** the value the prism stands at now: 0 for an outline not pushed yet, else its signed depth (push.ts) */
  value: number
  /** what a cut goes into behind the face (push.ts) */
  into: CutInto
  /** v50: the curved face's radius, which it stops short of (push.ts) */
  bend?: number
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
  /** v57: the other handles of the shape, which wait for it where they come too close */
  crowd?: HandleCrowd
  /** v57 (SPEC v57 rule 26): how far it goes where others are pushed with it */
  reach?: Pick<ValueRule, 'min' | 'max'>
  /** v57: a typed depth, how deep it may be, and whether several get it; left out: what a drag to there does */
  typed?: { max: number; onType: (depth: number) => void; several?: boolean }
}

export function PushArrow({ centre, out, rise = 0, value, into, bend, onDrag, onEnd, label, held, crowd, reach, typed }: PushArrowProps) {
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
  const far = (held ?? value) > 0 ? (held ?? value) + rise : 0
  const rule = pushRule(into, bend)
  return (
    <ArrowHandle
      name="push"
      crowd={crowd}
      rank={ALWAYS}
      at={{ x: centre.x + out.x * far, y: centre.y + out.y * far, z: centre.z + out.z * far }}
      direction={out}
      gapPx={HANDLE_GAP_PX}
      value={value}
      rule={{ ...rule, ...reach }}
      format={sizeText}
      number={{
        word: 'Depth',
        // What it says is which way too; a typed one is how deep, the way it goes now.
        text: (next) => pushLabel(pushed(next, into, bend)),
        of: Math.abs,
        to: (depth) => (value < 0 ? -depth : depth),
        rule: { min: 0, max: typed?.max ?? (value < 0 ? -rule.min : rule.max), step: rule.step },
        ...(typed && { onType: typed.onType, several: typed.several }),
        // An outline not pushed yet has no depth.
        onlyHeld: value === 0,
      }}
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
