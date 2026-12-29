// v55 (SPEC v55 rule 50): what a finger has no key for, as buttons.
import { emitToolKey } from '../../core/toolKeys'
import type { KeyFor } from './kinds/record'

export function KeyButtons({ useKeys }: { useKeys: () => readonly KeyFor[] }) {
  return useKeys().map(({ key, label, title }) => (
    <button key={label} type="button" className="bar-button" title={title} onClick={() => void emitToolKey(key)}>
      {label}
    </button>
  ))
}
