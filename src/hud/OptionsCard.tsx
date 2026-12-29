import { usePlacing } from '../core/groupActions'
import type { ToolId } from '../core/types'
import { useEditing, useUI } from '../core/ui'
import { CardRow } from './CardRow'
import { DraftButtons, PlacingCancel, TurnButton } from './DraftButtons'
import { DRAFT_TOOLS, TURN_TOOLS } from './draftKeys'
import { isStripTool, useBar } from '../features/bar/barStore'
import { isBarKind } from '../features/bar/barThing'
import { useFollowerGroup } from '../features/follow/useFollower'
import { GroupCard } from './GroupCard'
import { AddToggle } from './StickyToggles'
import { selectionPanel, tools } from './tools'

/** Shown for tools that have nothing to choose. v55: the stair's and the railing's words are in their strip (SPEC v55 rule 38). */
const HINTS: Record<Exclude<ToolId, 'stair' | 'railing'>, string> = {
  select: 'Click a wall, opening, floor, room, roof, column or stair to select it. Del removes it. Tab shows its points; right-click one to remove it.',
  wall: 'Drag to draw a straight wall. Ends snap to the grid; hold Alt and nothing snaps.',
  room: 'Drag a rectangle to raise four walls.',
  opening: 'Hover a wall and click to place. R flips it.',
  floor: 'Tap or click to set points. Done (or Enter) closes the shape.',
  roof: 'Tap or click to set points. Done (or Enter) closes the shape.',
  paint: 'Click one side of a wall to paint it.',
  column: 'Click to place a steel column.',
  shape: 'Click to place a shape.',
  measure: 'Click two points to measure between them',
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
  // v48 (SPEC v48 rule 5): a follower's parts selected together have their kind's card.
  const followerKind = useFollowerGroup()
  const strip = useBar((s) => s.strip !== null)
  if (!tool || isStripTool(tool.id)) return null
  // A group being placed can be cancelled from the card, as Esc cancels it (SPEC v20 20c rule 3).
  const cancel = placing ? <PlacingCancel /> : null
  if (groupSize > 1 && !followerKind) {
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
  const shownKind = selectedKind ?? followerKind
  // v55 (SPEC v55 rule 36): these three have a bar beside them instead.
  if (shownKind && isBarKind(shownKind)) return null
  const panel = shownKind ? selectionPanel(shownKind) : undefined
  if (panel) {
    return (
      <section className="options-card" aria-label={`${panel.label} options`}>
        <EditHint />
        {cancel}
        <h2>{groupSize > 1 ? `${panel.label} · ${groupSize}` : panel.label}</h2>
        {/* A room is drawn by its walls: it cannot be turned or duplicated alone, nor repeated (SPEC v12 rule 1). */}
        <CardRow keepOnly={selectedKind === 'room'} />
        <panel.Options />
      </section>
    )
  }
  // v55 (SPEC v55 rule 38): the open strip lies over this card's corner. A Cancel stays.
  if (tool.id === 'select' && strip && !placing) return null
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
