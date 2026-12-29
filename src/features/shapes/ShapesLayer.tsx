// Renders the shapes, the handles of a selected one under the select tool, and the shape tool while it is active.
import { Fragment, useEffect, useMemo } from 'react'
import { loadManifold } from '../../core/csg'
import { levelRelation } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { useEditing, useUI } from '../../core/ui'
import { useAnyUnhandled } from '../../core/visibility'
import { useHandleCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { useHandled } from '../../scene/handled'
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
 * Mounted under the select tool only: build mode's arrows (SPEC v10 Q11), of several on the last for all of them (SPEC v57 rule 26), and
 * for one alone the flat ring (rule 17), or edit mode's rings (Q12). Leaving the tool, switching mode or selecting something else drops a
 * drag in progress.
 */
function SelectedShapes({ crowd }: { crowd: HandleCrowd }) {
  // Esc takes back a drag in progress. The select tool's own Escape also clears the selection, as for columns.
  useToolKey('Escape', () => {
    if (!useShapeDrag.getState().drag) return false
    endShapeDrag(false)
    return true
  })
  const ids = useHandled('shape')
  const doc = useHouse((s) => s.doc)
  const shapes = useMemo(() => ids.flatMap((id) => doc.shapes[id] ?? []), [ids, doc.shapes])
  const editing = useEditing()
  useEffect(() => () => endShapeDrag(false), [ids, editing])
  const unhandled = useAnyUnhandled('shape', shapes)
  const above = useUI((s) => shapes.some(({ levelId }) => levelRelation(doc, levelId, s.activeLevelId) === 'above'))
  const others = useMemo(() => shapes.slice(0, -1), [shapes])
  const shape = shapes.at(-1)
  if (!shape || unhandled || above) return null
  const alone = others.length === 0
  if (editing && alone) return <ShapeRings key={shape.id} shape={shape} />
  return (
    <Fragment key={shape.id}>
      <ShapeArrows shape={shape} others={others} crowd={crowd} />
      {alone ? <ShapeRings shape={shape} flat /> : null}
      <WallShapeHandles shapes={shapes} crowd={crowd} />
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
      {tool === 'select' ? <SelectedShapes crowd={crowd} /> : null}
      {tool === 'shape' ? <ShapeTool /> : null}
    </>
  )
}
