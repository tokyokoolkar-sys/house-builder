// v57 (SPEC v57 rules 14 and 15): the number beside a handle. It draws nothing in the scene: it tells what stands there, and the page's
// one layer draws them all. Every handle has one, also a handle without a size, which the others keep clear of.
import { useLayoutEffect, useState } from 'react'
import { addNumber, NumberEntry, type NumberProps } from './handleNumbers'

export function HandleNumber(props: NumberProps) {
  const [entry] = useState(() => new NumberEntry(props))
  useLayoutEffect(() => entry.tell(props))
  useLayoutEffect(() => addNumber(entry), [entry])
  return null
}
