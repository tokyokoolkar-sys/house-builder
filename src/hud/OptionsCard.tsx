import type { ToolId } from '../core/types'
import { useUI } from '../core/ui'
import { tools } from './tools'

/** Shown for tools that have nothing to choose. */
const HINTS: Record<ToolId, string> = {
  select: 'Click a wall, opening, floor or roof to select it. Del removes it. Right-click a point to remove it.',
  wall: 'Drag to draw a straight wall. Ends snap to the grid.',
  room: 'Drag a rectangle to raise four walls.',
  opening: 'Hover a wall and click to place. R flips it.',
  floor: 'Click to set points. Enter closes the shape.',
  roof: 'Click to set points. Enter closes the shape.',
  paint: 'Click one side of a wall to paint it.',
}

export function OptionsCard() {
  const active = useUI((s) => s.tool)
  const tool = tools.find((t) => t.id === active)
  if (!tool) return null
  const { Options } = tool
  return (
    <section className="options-card" aria-label={`${tool.label} options`}>
      <h2>{tool.label}</h2>
      {Options ? <Options /> : <p>{HINTS[tool.id]}</p>}
    </section>
  )
}
