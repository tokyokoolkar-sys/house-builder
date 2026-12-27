// v55 (SPEC v55 rules 51 and 52): where the focus of a number's row rests once its box is done with, or the − or + that had it is
// at its end: in the row, where Tab goes on from, and in nothing one types in, so that the tools' keys work.
import { useLayoutEffect, type RefObject } from 'react'
import './fieldRest.css'

/** Stands between the box and the +. `says`: the row's name and value, for a screen reader; a new one draws it anew. */
export function FieldRest({ ref, says }: { ref: RefObject<HTMLSpanElement | null>; says: string }) {
  // A button that is disabled loses the focus to the page, but not before this.
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (focused instanceof HTMLButtonElement && focused.disabled && ref.current?.parentElement?.contains(focused)) ref.current.focus()
  })
  return <span ref={ref} className="field-rest" role="group" aria-label={says} tabIndex={-1} />
}
