// v57 (SPEC v57 rule 25): a line of More where one of a few is picked, for one thing or for several.
import type { Shared } from '../../core/editEach'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { MIXED } from './mixed'

interface ChoicesProps<Value> {
  label: string
  /** `never`: why it cannot be picked */
  choices: readonly { value: Value; name: string; never?: string }[]
  now: Shared<Value>
  onPick: (value: Value) => void
  /** counts, side by side in short buttons */
  counts?: true
}

/** One of a few, none of them lit where several differ. */
export function Choices<Value extends string | number>({ label, choices, now, onPick, counts }: ChoicesProps<Value>) {
  const buttons = choices.map(({ value, name, never }) => (
    <OptionButton key={value} selected={!now.mixed && now.value === value} disabled={never !== undefined} title={never} onClick={() => onPick(value)}>
      {name}
    </OptionButton>
  ))
  return (
    <OptionGroup label={label}>
      {counts ? <div className="opening-counts">{buttons}</div> : buttons}
      {now.mixed ? <span>{MIXED}</span> : null}
    </OptionGroup>
  )
}
