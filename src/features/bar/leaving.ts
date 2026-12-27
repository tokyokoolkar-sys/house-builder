// v55 (SPEC v55 rules 51 and 53): how something the bar opened goes: the focus it had returns to what opened it, and a still
// picture of it fades where it stood, so that nothing has to stay mounted for its own way out.
import { useLayoutEffect, type RefObject } from 'react'

/** as long as the fade in bar.css (--bar-out) */
const LEAVE_MS = 100

/** It and the lines in it that scroll. */
const scrollers = (element: HTMLElement) => [element, ...element.querySelectorAll<HTMLElement>('.strip-line')]

function fadeOut(gone: HTMLElement, parent: HTMLElement, scrolled: readonly { left: number; top: number }[]): void {
  const picture = gone.cloneNode(true) as HTMLElement
  picture.classList.add('bar-leaving')
  picture.inert = true
  for (const named of picture.querySelectorAll('[id]')) named.removeAttribute('id')
  parent.append(picture)
  scrollers(picture).forEach((one, i) => one.scrollTo({ ...scrolled[i], behavior: 'instant' }))
  setTimeout(() => picture.remove(), LEAVE_MS)
}

/** `opener`: the button that opened it, asked as it goes; left out for what no button opened. */
export function useLeaving(panel: RefObject<HTMLElement | null>, opener?: () => HTMLElement | null | undefined): void {
  useLayoutEffect(() => {
    const element = panel.current
    const parent = element?.parentElement
    if (!element || !parent) return
    return () => {
      if (opener && element.contains(document.activeElement)) opener()?.focus()
      const scrolled = scrollers(element).map(({ scrollLeft: left, scrollTop: top }) => ({ left, top }))
      // React takes the element out after this; while developing it also only pretends to, and then nothing has gone.
      queueMicrotask(() => {
        if (!element.isConnected && parent.isConnected) fadeOut(element, parent, scrolled)
      })
    }
    // Only as it comes and goes: `opener` is asked then, not followed.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
}
