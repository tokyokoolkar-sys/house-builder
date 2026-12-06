// The card of a selected void: its railing switch.
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { setRailing } from './voidEdits'

export function VoidOptions() {
  const id = useUI((s) => (s.selection?.kind === 'void' ? s.selection.id : undefined))
  const shape = useHouse((s) => (id ? s.doc.voids[id] : undefined))
  if (!shape) return null
  return (
    <OptionGroup label="Railing">
      <OptionButton selected={shape.railing} onClick={() => setRailing(shape.id, true)}>
        On
      </OptionButton>
      <OptionButton selected={!shape.railing} onClick={() => setRailing(shape.id, false)}>
        Off
      </OptionButton>
    </OptionGroup>
  )
}
