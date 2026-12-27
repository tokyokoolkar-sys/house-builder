// v55 (SPEC v55 rule 51): the bar's keys, there for as long as the page is.
import { useToolKey } from '../../core/toolKeys'
import { closeTopmost } from './barStore'

export function BarKeys() {
  // Asked before the others: while something of the bar is open, Esc is not the selection's yet.
  useToolKey('Escape', closeTopmost, true)
  return null
}
