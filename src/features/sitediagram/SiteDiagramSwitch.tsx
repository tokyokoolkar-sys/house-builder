// v23 (SPEC v23 D1): the Sun & wind switch beside Image, shown in Plan only.
import { useUI } from '../../core/ui'
import { toggleSiteDiagram, useSiteDiagram } from './siteDiagramStore'

export function SiteDiagramSwitch() {
  const on = useSiteDiagram((s) => s.diagram)
  const plan = useUI((s) => s.cameraMode === 'plan')
  if (!plan) return null
  return (
    <button
      type="button"
      className="icon-button cutaway-button"
      aria-label="Sun & wind"
      aria-pressed={on}
      title="Site diagram: the sun's rise and set at the solstices and equinox, the north and the wind (Plan only)"
      onClick={toggleSiteDiagram}
    >
      <span aria-hidden="true">Sun &amp; wind</span>
    </button>
  )
}
