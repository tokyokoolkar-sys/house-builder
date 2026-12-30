import { useEffect, useEffectEvent } from 'react'
import { useBar } from './barState'

/**
 * v57 (SPEC v57 rules 4 and 11): `drop` gives up what a drawing tool has begun once the hand has something else that the same tool draws:
 * another part, a fence of Garden's and then a railing, or another of the small buttons. Not at "By corners", which goes on with corners.
 */
export function useOtherInHand(drop: () => void): void {
  const other = useEffectEvent(drop)
  useEffect(() => useBar.subscribe((now, last) => void ((now.part !== last.part || (now.choice !== last.choice && now.choice !== 'corners')) && other())), [])
}
