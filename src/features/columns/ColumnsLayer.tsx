// Renders the columns and whichever controller the active tool needs.
import { useEffect } from 'react'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useEditing, useUI } from '../../core/ui'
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

  const id = useUI((s) => (s.selection?.kind === 'column' ? s.selection.id : undefined))
  const column = useHouse((s) => (id ? s.doc.columns[id] : undefined))
  // Size arrows are build mode's (SPEC v9 Q4).
  const editing = useEditing()
  return column && !editing ? <ColumnArrows column={column} /> : null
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
