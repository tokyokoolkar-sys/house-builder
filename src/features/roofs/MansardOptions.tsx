// The mansard's card: its break and its two pitches (SPEC v17 rule 11). Each value typed or stepped is one commit.
import type { FC } from 'react'
import { MANSARD_BREAK_DEFAULT, MANSARD_UPPER_DEFAULT } from '../../core/constants'
import type { RoofShape } from '../../core/types'
import { NumberField, OptionGroup } from '../../hud/controls'
import { commitRoof } from './edit'
import { degrees, metres } from './fields'
import { BREAK_RULE, LOWER_PITCH_RULE, UPPER_PITCH_RULE, withMansardValue } from './mansard'

export const MansardOptions: FC<{ roof: RoofShape }> = ({ roof }) => {
  if (roof.style !== 'mansard') return null
  const fields = [
    { key: 'breakHeight', label: 'Break', value: roof.breakHeight ?? MANSARD_BREAK_DEFAULT, rule: BREAK_RULE, format: metres },
    { key: 'pitchDeg', label: 'Lower pitch', value: roof.pitchDeg, rule: LOWER_PITCH_RULE, format: degrees },
    { key: 'pitchDegUpper', label: 'Upper pitch', value: roof.pitchDegUpper ?? MANSARD_UPPER_DEFAULT, rule: UPPER_PITCH_RULE, format: degrees },
  ] as const
  return (
    <>
      {fields.map(({ key, label, value, rule, format }) => (
        <OptionGroup key={key} label={label}>
          <NumberField
            label={label}
            value={value}
            rule={rule}
            format={format}
            onCommit={(next) => commitRoof(`Change roof ${label.toLowerCase()}`, roof, withMansardValue(roof, key, next))}
          />
        </OptionGroup>
      ))}
    </>
  )
}
