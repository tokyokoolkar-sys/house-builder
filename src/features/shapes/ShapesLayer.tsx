// Renders the shapes, the handles of a selected one under the select tool, and the shape tool while it is active.
import { useIsUnhandled } from '../../core/visibility'
import { Fragment, useEffect } from 'react'
import { loadManifold } from '../../core/csg'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useEditing, useUI } from '../../core/ui'
import { useHandleCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { ShapeArrows } from './ShapeArrows'
import { endShapeDrag, useShapeDrag } from './shapeDrag'
import { JoinMeshes } from './join/JoinMeshes'
import { ShapeMeshes } from './ShapeMeshes'
import { ShapeRings } from './ShapeRings'
import { ShapeTool } from './ShapeTool'
import { WallShapeHandles } from './WallShapeHandles'

/** The cut library is fetched the first time the house holds a cut (SPEC v10), not with the page. */
function useCutLibrary() {
  const hasCut = useHouse((s) => Object.values(s.doc.shapes).some((shape) => shape.mode === 'cut'))
  useEffect(() => {
    if (!hasCut) return
    loadManifold().catch(() => useUI.getState().toast('Cuts could not be loaded'))
  }, [hasCut])
}

/**
 * Mounted under the select tool only: for one shape selected alone, build mode's arrows (SPEC v10 Q11) with the flat ring
 * (SPEC v57 rule 17), or edit mode's rings (Q12). Leaving the tool, switching mode or selecting something else drops a drag in progress.
 */
function SelectedShape({ crowd }: { crowd: HandleCrowd }) {
  // Esc takes back a drag in progress. The select tool's own Escape also clears the selection, as for columns.
  useToolKey('Escape', () => {
    if (!useShapeDrag.getState().drag) return false
    endShapeDrag(false)
    return true
  })
  const id = useUI((s) => (s.selection?.kind === 'shape' ? s.selection.id : undefined))
  const shape = useHouse((s) => (id ? s.doc.shapes[id] : undefined))
  const editing = useEditing()
  useEffect(() => () => endShapeDrag(false), [id, editing])
  const unhandled = useIsUnhandled('shape', shape)
  if (!shape || unhandled) return null
  if (editing) return <ShapeRings key={shape.id} shape={shape} />
  return (
    <Fragment key={shape.id}>
      <ShapeArrows shape={shape} crowd={crowd} />
      <ShapeRings shape={shape} flat />
    </Fragment>
  )
}

export function ShapesLayer() {
  const tool = useUI((s) => s.tool)
  useCutLibrary()
  // v57: one for both, as a prism's push arrow and its lift are two of one shape's handles.
  const crowd = useHandleCrowd()
  return (
    <>
      <ShapeMeshes />
      <JoinMeshes />
      {tool === 'select' ? <SelectedShape crowd={crowd} /> : null}
      {tool === 'select' ? <WallShapeHandles crowd={crowd} /> : null}
      {tool === 'shape' ? <ShapeTool /> : null}
    </>
  )
}
