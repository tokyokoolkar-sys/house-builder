// Renders the stairs and whichever controller the active tool needs.
import { useAnyUnhandled } from '../../core/visibility'
import { useEffect, useMemo } from 'react'
import { useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useHandled } from '../../scene/handled'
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

  // Build mode's handles (SPEC v9 Q4). A stair turns by the bar's ↺ ↻, R and Shift+R, and edit mode's ring.
  const ids = useHandled('stair')
  const stored = useHouse((s) => s.doc.stairs)
  const stairs = useMemo(() => ids.flatMap((id) => stored[id] ?? []), [ids, stored])
  const unhandled = useAnyUnhandled('stair', stairs)
  return stairs.length > 0 && !unhandled ? <StairArrows key={stairs[stairs.length - 1].id} stairs={stairs} /> : null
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
