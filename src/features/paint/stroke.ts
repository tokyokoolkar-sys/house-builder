// The life of one stroke (and the pick-up), as the paint tool drives it: parts are collected while the
// button is down and painted together when it lets go.
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { CAP_TOAST } from '../catalog/catalogRules'
import { paintStroke, pickedUp, takesTexture, type Target } from './brush'
import { useBrush } from './brushStore'

/** how far apart, in pixels, a fast drag is sampled so it skips no part */
const SAMPLE_PX = 6

export interface ScreenPoint {
  x: number
  y: number
}

/** The points to look under for a move from `from` to `to`: `to` is always the last of them. */
export function samples(from: ScreenPoint, to: ScreenPoint): ScreenPoint[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / SAMPLE_PX))
  return Array.from({ length: steps }, (_, i) => ({
    x: from.x + ((to.x - from.x) * (i + 1)) / steps,
    y: from.y + ((to.y - from.y) * (i + 1)) / steps,
  }))
}

/**
 * Adds a part to the stroke once. v41: with a texture on the brush, a part that takes none is left out (and unfilled),
 * but kept as the one being passed, so the pointer's label names it ("· no texture") until the stroke reaches another.
 */
export function addToStroke(target: Target | null): void {
  const { stroke, texture, skipping } = useBrush.getState()
  if (!target) return
  if (texture && !takesTexture(target)) {
    if (skipping?.key !== target.key) useBrush.setState({ skipping: target })
    return
  }
  const known = stroke.some((one) => one.key === target.key)
  if (!known || skipping) useBrush.setState({ ...(known ? {} : { stroke: [...stroke, target] }), skipping: null })
}

export const dropStroke = () => useBrush.setState({ stroke: [], skipping: null })

export function endStroke(): void {
  const brush = useBrush.getState()
  dropStroke()
  // v41: a texture stroke that would bring a 17th id paints nothing and says why, as a card's pick does.
  if (paintStroke(brush.stroke, brush) === 'full') useUI.getState().toast(CAP_TOAST)
}

/** Loads the part's finish, colour and (v41) texture, or no texture, into the brush. No commit; Colour only stays as it is. */
export function pickUp(target: Target | null): void {
  const loaded = target && pickedUp(useHouse.getState().doc, target)
  if (loaded) useBrush.setState(loaded)
}
