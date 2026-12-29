// v22: the look of what is written on the plan (room names and areas, dimensions), v57: and at the storeys in Elevation: the HUD's font and
// ink, at a fixed screen size (hud.css), on its cream, so that it reads on any floor and wall. DOM, never drawn into the canvas, and never picked.
import type { CSSProperties } from 'react'

export const PLAN_TEXT: CSSProperties = {
  padding: '1px 5px',
  borderRadius: 6,
  // Ink on this is 7 to 1 or more, whatever lies under it.
  background: 'rgb(251 244 230 / 0.85)',
  color: 'var(--ink)',
  font: '600 var(--scene-text)/1.25 Inter, system-ui, sans-serif',
  whiteSpace: 'nowrap',
  textAlign: 'center',
  pointerEvents: 'none',
  userSelect: 'none',
}
