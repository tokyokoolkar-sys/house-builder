// v34 (SPEC v34 rule 8): the Thickness group on a glass opening's card: the presets and Custom, the unit's layers in one
// line, a millimetre field for Custom, and a line when the frame makes it draw thinner. Only the opening card shows it;
// railings keep their own glass. One pick is one commit, made by editOpeningUnit.
import { GLASS_UNIT_KINDS, GLASS_UNIT_MM_MAX, GLASS_UNIT_MM_MIN } from '../../core/constants'
import type { GlassUnit, GlassUnitKind, Opening } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { fitText, layersText, THIN, unitMillimetres } from '../glass/glassUnit'
import { editOpeningUnit } from './edit'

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

export function GlassUnitControls({ opening, frameDepth }: { opening: Opening; frameDepth: number }) {
  const unit = opening.unit ?? THIN
  const fit = fitText(unit, frameDepth)
  return (
    <>
      <OptionGroup label="Thickness">
        {GLASS_UNIT_KINDS.map((kind) => (
          <OptionButton key={kind} selected={unit.kind === kind} onClick={() => editOpeningUnit(opening.id, picked(kind, unit))}>
            {UNIT_LABELS[kind]}
          </OptionButton>
        ))}
      </OptionGroup>
      {unit.kind === 'custom' ? (
        <OptionGroup label="Custom">
          <NumberField label="Custom" value={unit.mm} rule={CUSTOM_MM} format={(mm) => `${mm} mm`} onCommit={(mm) => editOpeningUnit(opening.id, { kind: 'custom', mm })} />
        </OptionGroup>
      ) : null}
      <p className="opening-hint">{layersText(unit)}</p>
      {fit ? <p className="opening-hint">{fit}</p> : null}
    </>
  )
}
