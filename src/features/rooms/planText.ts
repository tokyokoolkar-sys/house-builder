// v22: the look of text written on the plan (room names and areas, dimensions): the HUD's font and ink, at a fixed
// screen size, on a pale halo so it reads on any floor. DOM, never drawn into the canvas, and never picked.
import type { CSSProperties } from 'react'

const HALO = '#fbf4e6'

export const PLAN_TEXT: CSSProperties = {
  color: '#241b13',
  font: '600 12px/1.25 Inter, system-ui, sans-serif',
  whiteSpace: 'nowrap',
  textAlign: 'center',
  pointerEvents: 'none',
  userSelect: 'none',
  textShadow: `0 0 2px ${HALO}, 0 0 3px ${HALO}, 0 0 4px ${HALO}`,
}
