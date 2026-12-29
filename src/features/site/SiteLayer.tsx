import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { useBar } from '../bar/barState'
import { LotArrows } from './LotArrows'
import { StreetClicks, StreetTool } from './StreetTool'

export function SiteLayer() {
  const tool = useUI((s) => s.tool)
  const viewing = useUI((s) => s.viewing !== null)
  // Seen from the side the lot is a line.
  const flat = useUI((s) => s.cameraMode === 'elevation')
  const garden = useBar((s) => s.part === 'garden')
  const street = useHouse((s) => s.doc.site.context !== undefined)
  if (viewing || flat) return null
  return (
    <>
      {garden ? <LotArrows /> : null}
      {tool === 'site' ? <StreetTool /> : null}
      {tool === 'select' && street ? <StreetClicks /> : null}
    </>
  )
}
