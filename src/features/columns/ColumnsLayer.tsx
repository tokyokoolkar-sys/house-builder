// Renders the columns and whichever controller the active tool needs.
import { useEffect, useMemo } from 'react'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useHandled } from '../../scene/handled'
import { ColumnArrows } from './ColumnArrows'
import { ColumnMeshes } from './ColumnMeshes'
import { ColumnTool } from './ColumnTool'
import { endColumnDrag, useColumnDrag } from './columnDrag'

/** Mounted only under the select tool. Leaving the tool, or deselecting, drops a drag in progress. */
function SelectedColumn() {
  // Esc takes back a drag in progress. The select tool's own Escape also clears the selection, as the wall bend handle's Escape does.
  useToolKey('Escape', () => {
    if (!useColumnDrag.getState().drag) return false
    endColumnDrag(false)
    return true
  })
  useEffect(() => () => endColumnDrag(false), [])

  // Size arrows are build mode's (SPEC v9 Q4); v57 (SPEC v57 rule 26): of several they stand on the one selected last.
  const ids = useHandled('column')
  const stored = useHouse((s) => s.doc.columns)
  const columns = useMemo(() => ids.flatMap((id) => stored[id] ?? []), [ids, stored])
  return columns.length > 0 ? <ColumnArrows columns={columns} /> : null
}

export function ColumnsLayer() {
  const tool = useUI((s) => s.tool)
  return (
    <>
      <ColumnMeshes />
      {tool === 'column' ? <ColumnTool /> : null}
      {tool === 'select' ? <SelectedColumn /> : null}
    </>
  )
}
