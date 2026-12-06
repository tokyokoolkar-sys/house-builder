// The paint card: one wall-side finish, chosen with the same picker as every other card.
import { WALL_FINISH_KINDS } from '../../core/constants'
import { NATURAL, withKind } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { WallFinishKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { FinishControls } from '../../hud/FinishPicker'

export function PaintOptions() {
  const paintFinish = useUI((s) => s.paintFinish)
  const setPaintFinish = useUI((s) => s.setPaintFinish)
  const customs = useHouse((s) => s.doc.customColors)
  return (
    <FinishControls
      family="wall"
      kinds={WALL_FINISH_KINDS}
      finish={paintFinish}
      customs={customs}
      onKind={(kind) => setPaintFinish(withKind(paintFinish, kind as WallFinishKind, NATURAL.wall))}
      onColor={(color) => setPaintFinish({ ...paintFinish, color })}
    />
  )
}
