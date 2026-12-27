// The card of a selected void: its railing switch.
import { railingPart, railingRailPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { FinishPicker } from '../../hud/FinishPicker'
import { setRailing } from './voidEdits'

export function VoidOptions() {
  const id = useUI((s) => (s.selection?.kind === 'void' ? s.selection.id : undefined))
  const shape = useHouse((s) => (id ? s.doc.voids[id] : undefined))
  if (!shape) return null
  return (
    <>
      <OptionGroup label="Railing">
        <OptionButton selected={shape.railing} onClick={() => setRailing(shape.id, true)}>
          On
        </OptionButton>
        <OptionButton selected={!shape.railing} onClick={() => setRailing(shape.id, false)}>
          Off
        </OptionButton>
      </OptionGroup>
      {shape.railing ? (
        <FinishPicker
          key={shape.id}
          parts={
            // v55 (SPEC v55 rule 15): a styled railing has two colours, Plain its one.
            shape.railingStyle
              ? [
                  { key: 'railing', label: 'Frame', part: railingPart(shape.id) },
                  { key: 'rail', label: 'Handrail', part: railingRailPart(shape.id) },
                ]
              : [{ key: 'railing', label: 'Railing', part: railingPart(shape.id) }]
          }
        />
      ) : null}
    </>
  )
}
