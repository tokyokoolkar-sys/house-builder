// The life of one stroke (and the pick-up), as the paint tool drives it: parts are collected while the
// button is down and painted together when it lets go.
import { useHouse } from '../../core/store'
import { paintStroke, type Target } from './brush'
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

export function addToStroke(target: Target | null): void {
  const { stroke } = useBrush.getState()
  if (target && !stroke.some((one) => one.key === target.key)) useBrush.setState({ stroke: [...stroke, target] })
}

export const dropStroke = () => useBrush.setState({ stroke: [] })

export function endStroke(): void {
  const brush = useBrush.getState()
  dropStroke()
  paintStroke(brush.stroke, brush)
}

/** Loads the part's finish and colour into the brush. No commit; Colour only stays as it is. */
export function pickUp(target: Target | null): void {
  const finish = target?.finish.read(useHouse.getState().doc)
  if (target && finish) useBrush.setState({ family: target.finish.family, kind: finish.kind, color: finish.color })
}
