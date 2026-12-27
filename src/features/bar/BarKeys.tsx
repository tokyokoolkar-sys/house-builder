// v55 (SPEC v55 rules 40, 51 and 52): what the bar and the strip hear of the keys and of presses on the scene, there for as long
// as the page is; and what a screen reader hears of a change.
import { useEffect } from 'react'
import { useToolKey } from '../../core/toolKeys'
import { pressEscape, useBar } from './barStore'
import { scenePressed, watchScene } from './scenePress'

export function BarKeys() {
  // Asked before the others: while something of the bar is open, Esc is not the selection's yet.
  useToolKey('Escape', () => pressEscape(scenePressed()), true)
  useEffect(watchScene, [])

  // On the page from the start, so that what comes into it is heard; the same words twice are two changes.
  const { words, count } = useBar((s) => s.said)
  return (
    <p className="visually-hidden" role="status">
      <span key={count}>{words}</span>
    </p>
  )
}
