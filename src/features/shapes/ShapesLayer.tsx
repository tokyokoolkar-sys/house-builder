// Renders the shapes, and the shape tool while it is active.
import { useEffect } from 'react'
import { loadManifold } from '../../core/csg'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { ShapeMeshes } from './ShapeMeshes'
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

export function ShapesLayer() {
  const tool = useUI((s) => s.tool)
  useCutLibrary()
  return (
    <>
      <ShapeMeshes />
      {tool === 'select' ? <WallShapeHandles /> : null}
      {tool === 'shape' ? <ShapeTool /> : null}
    </>
  )
}
