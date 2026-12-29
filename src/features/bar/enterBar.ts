// v55 (SPEC v55 rule 52): Enter, where nothing is begun, takes the focus to the bar or the strip: Tab, which would, belongs to edit
// mode while nothing has the focus.
import { usePlacing } from '../../core/groupActions'
import { useBar } from './barState'
import { partRecord } from './kinds'

const find = (selector: string) => document.querySelector<HTMLElement>(selector)

/** The first button of the bar, or the framed picture of the strip while its part is in the hand or nothing has a bar. */
export function enterable(): HTMLElement | null {
  const strip = find('.strip [aria-current="true"]') ?? find('.strip .picture')
  return partRecord(useBar.getState().part)?.strip ? strip : (find('.bar[data-spot] button:not(:disabled)') ?? strip)
}

export function enterBar(): void {
  if (usePlacing.getState().placing) return
  // After the key itself, which would press the button it finds there.
  setTimeout(() => enterable()?.focus())
}
