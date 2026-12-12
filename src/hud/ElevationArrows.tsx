import { useUI } from '../core/ui'
import { stepElevationSide } from '../features/view/cameraMode'

const ARROW_STYLE = {
  position: 'absolute',
  top: '50%',
  width: 44,
  height: 44,
  borderRadius: '50%',
  transform: 'translateY(-50%)',
  display: 'grid',
  placeItems: 'center',
  fontSize: 18,
} as const

/** Elevation's turn buttons (SPEC v14 rule 8): round, at the screen's left and right middle, the next side round. */
export function ElevationArrows() {
  const shown = useUI((s) => s.cameraMode === 'elevation')
  if (!shown) return null
  return (
    <>
      <button type="button" className="glass" style={{ ...ARROW_STYLE, left: 16 }} aria-label="Turn left" onClick={() => stepElevationSide(-1)}>
        ◀
      </button>
      <button type="button" className="glass" style={{ ...ARROW_STYLE, right: 16 }} aria-label="Turn right" onClick={() => stepElevationSide(1)}>
        ▶
      </button>
    </>
  )
}
