// v55 (SPEC v55 rules 40, 51 and 52): what the bar and the strip hear of the keys and of presses on the scene, there for as long
// as the page is; and what a screen reader hears of a change.
import { useEffect } from 'react'
import { usePlacing } from '../../core/groupActions'
import { clickSlop, tapAllowed } from '../../core/pointer'
import { useToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { useRailingDraft } from '../railings/railingDraft'
import { closeStrip, isStripTool, pressEscape, useBar } from './barStore'

/** Whether the scene is pressed now, by the left button or a finger. */
let scenePressed = false

const handEmpty = () => useUI.getState().tool === 'select' && !usePlacing.getState().placing

/** The first button of the bar, or the framed picture of the strip while its tool is in the hand or nothing has a bar. */
function enterable(): HTMLElement | null {
  const strip = document.querySelector<HTMLElement>('.strip [aria-current="true"], .strip .picture')
  const bar = document.querySelector<HTMLElement>('.bar[data-spot] button:not(:disabled)')
  return isStripTool(useUI.getState().tool) ? strip : (bar ?? strip)
}

export function BarKeys() {
  // Asked before the others: while something of the bar is open, Esc is not the selection's yet.
  useToolKey('Escape', () => pressEscape(scenePressed), true)
  // Tab belongs to edit mode while nothing has the focus, so Enter, where nothing is begun, takes it to the bar or the strip.
  useToolKey('Enter', () => {
    if (usePlacing.getState().placing || useRailingDraft.getState().points.length > 0) return
    // After the key itself, which would press the button it finds there.
    setTimeout(() => enterable()?.focus())
  })

  // Anything touched in the scene with the hand empty closes the strip: a finger only by a tap, for with one it turns the view.
  useEffect(() => {
    let from: PointerEvent | null = null
    const down = (event: PointerEvent) => {
      if (event.button !== 0 || !(event.target instanceof HTMLCanvasElement)) return
      scenePressed = true
      from = event
      if (event.pointerType !== 'touch' && handEmpty()) closeStrip()
    }
    const up = (event: PointerEvent) => {
      if (event.button !== 0 && event.type !== 'pointercancel') return
      const tapped = from?.pointerType === 'touch' && event.type === 'pointerup' && tapAllowed(event) && Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) <= clickSlop()
      scenePressed = false
      from = null
      if (tapped && handEmpty()) closeStrip()
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
  }, [])

  // On the page from the start, so that what comes into it is heard; the same words twice are two changes.
  const { words, count } = useBar((s) => s.said)
  return (
    <p className="visually-hidden" role="status">
      <span key={count}>{words}</span>
    </p>
  )
}
