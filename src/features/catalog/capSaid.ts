// v57: what a tool places next may come without the texture it was to have (finishesThatFit). That is said at the first of them, and
// not again before the hand has had something else in it.
import { useUI } from '../../core/ui'
import { CAP_TOAST } from './catalogRules'

let said = false
useUI.subscribe(({ tool }, last) => {
  if (tool !== last.tool) said = false
})

export function sayCapOnce(): void {
  if (!said) useUI.getState().toast(CAP_TOAST)
  said = true
}
