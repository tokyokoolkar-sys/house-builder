import type { ToolId } from '../core/types'
import { useUI } from '../core/ui'
import { selectionPanel, tools } from './tools'

/** Shown for tools that have nothing to choose. */
const HINTS: Record<ToolId, string> = {
  select: 'Click a wall, opening, floor, room, roof, column or stair to select it. Del removes it. Right-click a point to remove it.',
  wall: 'Drag to draw a straight wall. Ends snap to the grid.',
  room: 'Drag a rectangle to raise four walls.',
  opening: 'Hover a wall and click to place. R flips it.',
  floor: 'Click to set points. Enter closes the shape.',
  roof: 'Click to set points. Enter closes the shape.',
  paint: 'Click one side of a wall to paint it.',
  column: 'Click to place a steel column.',
  stair: 'Click to place a stair foot, then click the way it climbs.',
}

export function OptionsCard() {
  const active = useUI((s) => s.tool)
  const tool = tools.find((t) => t.id === active)
  const selectedKind = useUI((s) => (s.tool === 'select' ? (s.selection?.kind ?? null) : null))
  if (!tool) return null
  // Under the select tool, a selected object's own card replaces the hint.
  const panel = selectedKind ? selectionPanel(selectedKind) : undefined
  if (panel) {
    return (
      <section className="options-card" aria-label={`${panel.label} options`}>
        <h2>{panel.label}</h2>
        <panel.Options />
      </section>
    )
  }
  const { Options } = tool
  return (
    <section className="options-card" aria-label={`${tool.label} options`}>
      <h2>{tool.label}</h2>
      {Options ? <Options /> : <p>{HINTS[tool.id]}</p>}
    </section>
  )
}
