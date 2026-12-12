// The ceiling card for a pitched roof: a flat ceiling and its beams (SPEC v17 rules 5-6, track I).
import type { FC } from 'react'
import type { RoofShape } from '../../core/types'
import { OptionButton, OptionGroup, NumberField } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { METRE_STEPS } from '../../scene/arrowMath'
import {
  BEAM_SIZE_MAX,
  BEAM_SIZE_MIN,
  BEAM_SPACING_MAX,
  BEAM_SPACING_MIN,
} from '../../core/constants'
import { roofBeamsPart, roofCeilingPart } from '../../core/finishEdit'
import { commitRoof } from './edit'
import { metres } from './fields'
import { BEAM_STYLES, defaultBeams, withBeams, withCeiling } from './roofCeiling'

/** The beam size's step, metres (a centimetre finer than the spacing's). */
const SIZE_STEP = 0.01

function BeamOptions({ roof }: { roof: RoofShape }) {
  const beams = roof.beams
  const setBeams = (next: RoofShape['beams'] | undefined, label: string) => commitRoof(label, roof, withBeams(roof, next))
  return (
    <>
      <OptionGroup label="Beams">
        <OptionButton
          selected={beams !== undefined}
          onClick={() => setBeams(beams ? undefined : defaultBeams(), beams ? 'Remove roof beams' : 'Add roof beams')}
        >
          Beams
        </OptionButton>
      </OptionGroup>
      {beams ? (
        <>
          <OptionGroup label="Spacing">
            <NumberField
              label="Spacing"
              value={beams.spacing}
              rule={{ min: BEAM_SPACING_MIN, max: BEAM_SPACING_MAX, step: METRE_STEPS.step }}
              format={metres}
              onCommit={(spacing) => setBeams({ ...beams, spacing }, 'Change beam spacing')}
            />
          </OptionGroup>
          <OptionGroup label="Size">
            <NumberField
              label="Size"
              value={beams.size}
              rule={{ min: BEAM_SIZE_MIN, max: BEAM_SIZE_MAX, step: SIZE_STEP }}
              format={metres}
              onCommit={(size) => setBeams({ ...beams, size }, 'Change beam size')}
            />
          </OptionGroup>
          <FinishPicker key={`beams-${roof.id}`} parts={[{ key: 'beams', label: 'Beams', part: roofBeamsPart(roof.id) }]} />
        </>
      ) : null}
    </>
  )
}

/** The ceiling choice on a pitched roof's card; a flat roof is its own ceiling, so it has none. */
export const RoofCeilingOptions: FC<{ roof: RoofShape }> = ({ roof }) => {
  if (roof.style === 'flat') return null
  const flat = roof.ceiling === 'flat'
  const choose = (next: boolean) => {
    if (next === flat) return
    commitRoof(next ? 'Make roof ceiling flat' : 'Make roof ceiling open', roof, withCeiling(roof, next))
  }
  return (
    <>
      <OptionGroup label="Ceiling">
        <OptionButton selected={!flat} onClick={() => choose(false)}>
          Open
        </OptionButton>
        <OptionButton selected={flat} onClick={() => choose(true)}>
          Flat
        </OptionButton>
      </OptionGroup>
      {flat ? <FinishPicker key={`ceiling-${roof.id}`} parts={[{ key: 'ceiling', label: 'Ceiling', part: roofCeilingPart(roof.id) }]} /> : null}
      {!flat && BEAM_STYLES.includes(roof.style) ? <BeamOptions roof={roof} /> : null}
    </>
  )
}
