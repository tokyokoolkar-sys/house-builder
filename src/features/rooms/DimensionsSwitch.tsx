// v22 (SPEC v22 N3): the Dimensions switch beside Clearances, shown in Plan only.
import { useUI } from '../../core/ui'
import { toggleDimensions, useDimensions } from './dimensionsStore'

export function DimensionsSwitch() {
  const on = useDimensions((s) => s.dimensions)
  const plan = useUI((s) => s.cameraMode === 'plan')
  if (!plan) return null
  return (
    <button
      type="button"
      className="icon-button cutaway-button"
      aria-label="Dimensions"
      aria-pressed={on}
      title="Dimensions: the active level's overall sizes and its corners, outside each side"
      onClick={toggleDimensions}
    >
      <span aria-hidden="true">Dimensions</span>
    </button>
  )
}
