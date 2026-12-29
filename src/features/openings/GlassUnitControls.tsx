// v34 (SPEC v34 rule 8): the Thickness group on a glass opening's card: the presets and Custom, the unit's layers in one
// line, a millimetre field for Custom, and a line when the frame makes it draw thinner. v50: and on the card of a glazed hole
// through a roof; railings keep their own glass. One pick is one commit, made by the caller.
import { GLASS_UNIT_KINDS, GLASS_UNIT_MM_MAX, GLASS_UNIT_MM_MIN } from '../../core/constants'
import type { GlassUnit, GlassUnitKind } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { MIXED } from '../bar/mixed'
import { fitText, layersText, unitMillimetres } from '../glass/glassUnit'
import './openings.css'

const UNIT_LABELS: Record<GlassUnitKind, string> = {
  thin: 'Thin',
  single: 'Single',
  laminated: 'Laminated',
  double: 'Double',
  triple: 'Triple',
  block: 'Block',
  custom: 'Custom',
}
const CUSTOM_MM = { min: GLASS_UNIT_MM_MIN, max: GLASS_UNIT_MM_MAX, step: 1 }

/** The unit a button asks for: Custom starts at the thickness the opening has now. */
const picked = (kind: GlassUnitKind, now: GlassUnit): GlassUnit =>
  kind === 'custom' ? { kind, mm: now.kind === 'custom' ? now.mm : unitMillimetres(now) } : { kind }

interface GlassUnitControlsProps {
  unit: GlassUnit
  frameDepth: number
  /** v57 (SPEC v57 rule 25): several have different ones, of which `unit` is one's: none is shown as theirs */
  mixed?: boolean
  /** the unit as picked; the caller makes the one commit */
  onPick: (unit: GlassUnit) => void
}

export function GlassUnitControls({ unit, frameDepth, mixed = false, onPick }: GlassUnitControlsProps) {
  const fit = mixed ? null : fitText(unit, frameDepth)
  return (
    <>
      <OptionGroup label="Thickness">
        {GLASS_UNIT_KINDS.map((kind) => (
          <OptionButton key={kind} selected={!mixed && unit.kind === kind} onClick={() => onPick(picked(kind, unit))}>
            {UNIT_LABELS[kind]}
          </OptionButton>
        ))}
        {mixed ? <span>{MIXED}</span> : null}
      </OptionGroup>
      {!mixed && unit.kind === 'custom' ? (
        <OptionGroup label="Custom">
          <NumberField label="Custom" value={unit.mm} rule={CUSTOM_MM} format={(mm) => `${mm} mm`} onCommit={(mm) => onPick({ kind: 'custom', mm })} />
        </OptionGroup>
      ) : null}
      {mixed ? null : <p className="opening-hint">{layersText(unit)}</p>}
      {fit ? <p className="opening-hint">{fit}</p> : null}
    </>
  )
}
