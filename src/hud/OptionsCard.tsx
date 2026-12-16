import { usePlacing } from '../core/groupActions'
import type { ToolId } from '../core/types'
import { useEditing, useUI } from '../core/ui'
import { BAR_KINDS, BAR_ON, HANDLED_SIZES } from '../features/bar/barFlag'
import { useBar } from '../features/bar/barStore'
import { CardRow } from './CardRow'
import { HideGroups } from './controls'
import { DraftButtons, PlacingCancel, TurnButton } from './DraftButtons'
import { DRAFT_TOOLS, TURN_TOOLS } from './draftKeys'
import { GroupCard } from './GroupCard'
import { AddToggle } from './StickyToggles'
import { selectionPanel, tools } from './tools'

/** Shown for tools that have nothing to choose. */
const HINTS: Record<ToolId, string> = {
  select: 'Click a wall, opening, floor, room, roof, column or stair to select it. Del removes it. Tab shows its points; right-click one to remove it.',
  wall: 'Drag to draw a straight wall. Ends snap to the grid.',
  room: 'Drag a rectangle to raise four walls.',
  opening: 'Hover a wall and click to place. R flips it.',
  floor: 'Tap or click to set points. Done (or Enter) closes the shape.',
  roof: 'Tap or click to set points. Done (or Enter) closes the shape.',
  paint: 'Click one side of a wall to paint it.',
  column: 'Click to place a steel column.',
  stair: 'Click to place a stair foot, then click the way it climbs.',
  shape: 'Click to place a shape.',
  measure: 'Click two points to measure between them',
  railing: 'Tap or click points along an edge; Done or a double-click finishes',
  furniture: 'Pick a piece, then click the floor to place it',
  site: 'Set the size of the lot',
}

/** Says edit mode is on, over whatever the card shows (SPEC v9 Q2). */
function EditHint() {
  const editing = useEditing()
  return editing ? <p className="edit-hint">Edit mode · Tab to leave</p> : null
}

export function OptionsCard() {
  const active = useUI((s) => s.tool)
  const tool = tools.find((t) => t.id === active)
  const selectedKind = useUI((s) => (s.tool === 'select' ? (s.selection?.kind ?? null) : null))
  const groupSize = useUI((s) => (s.tool === 'select' ? s.selected.length : 0))
  const placing = usePlacing((s) => s.placing !== null)
  const editing = useEditing()
  const more = useBar((s) => s.more)
  if (!tool) return null
  // A group being placed can be cancelled from the card, as Esc cancels it (SPEC v20 20c rule 3).
  const cancel = placing ? <PlacingCancel /> : null
  if (groupSize > 1) {
    return (
      <section className="options-card" aria-label="Group options">
        <EditHint />
        {cancel}
        <h2>{groupSize} selected</h2>
        <CardRow />
        <GroupCard />
      </section>
    )
  }
  // Under the select tool, a selected object's own card replaces the hint.
  const panel = selectedKind ? selectionPanel(selectedKind) : undefined
  // v37 prototype (?bar): the bar at the object stands in for the card, which opens from its More, without the rows the
  // bar holds and the sizes the arrows show (DECISIONS v37 round 2 Q2).
  if (panel && selectedKind && BAR_ON && !editing && BAR_KINDS.has(selectedKind)) {
    if (!more) return null
    return (
      <section className="options-card bar-more" aria-label={`${panel.label}: more`}>
        {cancel}
        <div className="bar-more-head">
          <h2>{panel.label}</h2>
          <button type="button" className="bar-more-close" aria-label="Close" title="Close (Esc)" onClick={() => useBar.getState().setMore(false)}>
            ×
          </button>
        </div>
        <CardRow keepOnly />
        <HideGroups labels={HANDLED_SIZES[selectedKind] ?? new Set()}>
          <panel.Options />
        </HideGroups>
      </section>
    )
  }
  if (panel) {
    return (
      <section className="options-card" aria-label={`${panel.label} options`}>
        <EditHint />
        {cancel}
        <h2>{panel.label}</h2>
        {/* A room is drawn by its walls: it cannot be turned or duplicated alone, nor repeated (SPEC v12 rule 1). */}
        <CardRow keepOnly={selectedKind === 'room'} />
        <panel.Options />
      </section>
    )
  }
  const { Options } = tool
  const drafts = DRAFT_TOOLS.includes(tool.id)
  // R turns the tool's draft (v20 20c): with the draft buttons where there are some, else on its own.
  const turns = TURN_TOOLS.includes(tool.id)
  return (
    <section className="options-card" aria-label={`${tool.label} options`}>
      <EditHint />
      {cancel}
      <h2>{tool.label}</h2>
      {Options ? <Options /> : <p>{HINTS[tool.id]}</p>}
      {drafts ? <DraftButtons turn={turns} /> : null}
      {turns && !drafts ? <TurnButton /> : null}
      {tool.id === 'select' ? <AddToggle /> : null}
    </section>
  )
}
