import { usePlacing } from '../core/groupActions'
import type { ToolId } from '../core/types'
import { useEditing, useUI } from '../core/ui'
import { CardRow } from './CardRow'
import { DraftButtons, PlacingCancel, TurnButton } from './DraftButtons'
import { DRAFT_TOOLS, TURN_TOOLS } from './draftKeys'
import { measured } from '../features/bar/barLayout'
import { useBar } from '../features/bar/barStore'
import { useBarThing } from '../features/bar/barThing'
import { partRecord } from '../features/bar/kinds'
import { useFollowerGroup } from '../features/follow/useFollower'
import { GroupCard } from './GroupCard'
import { selectionPanel, tools } from './tools'

/** Shown for tools that have nothing to choose. A part with a strip or a line has its words there (SPEC v55 rule 38, v57 rule 6). */
const HINTS: Partial<Record<ToolId, string>> = {
  wall: 'Drag to draw a straight wall. Ends snap to the grid; hold Alt and nothing snaps.',
  opening: 'Hover a wall and click to place. R flips it.',
  floor: 'Tap or click to set points. Done (or Enter) closes the shape.',
  roof: 'Tap or click to set points. Done (or Enter) closes the shape.',
  paint: 'Click one side of a wall to paint it.',
  column: 'Click to place a steel column.',
  shape: 'Click to place a shape.',
  furniture: 'Pick a piece, then click the floor to place it',
  site: 'Set the size of the lot',
}

/** v57 (SPEC v57 rule 15): the numbers in the scene keep clear of it. */
const card = measured('card')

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
  const part = partRecord(useBar((s) => s.part))
  // v55 (SPEC v55 rule 36): what has a bar beside it has no card.
  const barred = useBarThing() !== null
  if (!tool || part?.strip || part?.useLine || barred) return null
  // A group being placed can be cancelled from the card, as Esc cancels it (SPEC v20 20c rule 3).
  const cancel = placing ? <PlacingCancel /> : null
  if (groupSize > 1 && !followerKind) {
    return (
      <section ref={card} className="options-card" aria-label="Group options">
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
  const panel = shownKind ? selectionPanel(shownKind) : undefined
  if (panel) {
    return (
      <section ref={card} className="options-card" aria-label={`${panel.label} options`}>
        <EditHint />
        {cancel}
        <h2>{groupSize > 1 ? `${panel.label} · ${groupSize}` : panel.label}</h2>
        {/* A room is drawn by its walls: it cannot be turned or duplicated alone, nor repeated (SPEC v12 rule 1). */}
        <CardRow keepOnly={selectedKind === 'room'} />
        <panel.Options />
      </section>
    )
  }
  // v57 (SPEC v57 rule 5): an empty hand has no card.
  if (tool.id === 'select') return null
  const { Options } = tool
  const drafts = DRAFT_TOOLS.includes(tool.id)
  // R turns the tool's draft (v20 20c): with the draft buttons where there are some, else on its own.
  const turns = TURN_TOOLS.includes(tool.id)
  return (
    <section ref={card} className="options-card" aria-label={`${tool.label} options`}>
      <EditHint />
      {cancel}
      <h2>{tool.label}</h2>
      {Options ? <Options /> : <p>{HINTS[tool.id]}</p>}
      {drafts ? <DraftButtons turn={turns} /> : null}
      {turns && !drafts ? <TurnButton /> : null}
    </section>
  )
}
