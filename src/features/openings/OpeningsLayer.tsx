import { useEffect } from 'react'
import { useUI } from '../../core/ui'
import { OpeningGhost } from './OpeningGhost'
import { OpeningMeshes } from './OpeningMeshes'
import { PlaceController } from './PlaceController'
import { useOpeningGhost } from './ghostStore'

/** Always mounted: the openings, and the ghost while a drag or the placement tool is at work. */
export function OpeningsLayer() {
  const tool = useUI((s) => s.tool)
  // A ghost left over from the last tool would stay on screen, so clear it whenever the tool changes.
  useEffect(() => () => useOpeningGhost.getState().hide(), [tool])
  return (
    <>
      <OpeningMeshes />
      <OpeningGhost />
      {tool === 'opening' ? <PlaceController /> : null}
    </>
  )
}
