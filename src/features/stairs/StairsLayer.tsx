// Renders the stairs and whichever controller the active tool needs.
import { useIsUnhandled } from '../../core/visibility'
import { useEffect } from 'react'
import { useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useEditing, useUI } from '../../core/ui'
import { StairArrows } from './StairArrows'
import { StairMeshes } from './StairMeshes'
import { StairTool } from './StairTool'
import { endStairDrag, useStairDrag } from './stairDrag'

/** Mounted only under the select tool. Leaving the tool, or deselecting, drops a drag in progress. */
function SelectedStair() {
  // Esc takes back a drag of its body and, asked first, keeps the select tool's own Escape from clearing the selection. An arrow
  // has a session of its own to end (scene/handleSession), which must hear it.
  useToolKey(
    'Escape',
    () => {
      const { drag } = useStairDrag.getState()
      if (!drag || drag.arrow) return false
      endStairDrag(false)
      return true
    },
    true,
  )
  useEffect(() => () => endStairDrag(false), [])

  const id = useUI((s) => (s.selection?.kind === 'stair' ? s.selection.id : undefined))
  const stair = useHouse((s) => (id ? s.doc.stairs[id] : undefined))
  // Build mode's handles (SPEC v9 Q4). A stair turns by the card row's ↺ ↻, R and Shift+R, and edit mode's ring.
  const editing = useEditing()
  const unhandled = useIsUnhandled('stair', stair)
  if (!stair || editing || unhandled) return null
  return <StairArrows key={stair.id} stair={stair} />
}

export function StairsLayer() {
  const tool = useUI((s) => s.tool)
  const levelId = useActiveLevel().id
  return (
    <>
      <StairMeshes />
      {tool === 'stair' ? <StairTool key={levelId} /> : null}
      {tool === 'select' ? <SelectedStair /> : null}
    </>
  )
}
