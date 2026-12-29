// v55 (SPEC v55 rule 38), v57 (SPEC v57 rule 1): a line of buttons that scrolls sideways where it does not fit, and shows that there is
// more: the pictures of the strip and the names of the row.
import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type WheelEvent } from 'react'
import { smoothly } from './smoothly'

/** what the buttons at its ends cover */
const PAGE_BUTTON = 48

/** Marks on the line which ends of it have more to show; nothing is drawn anew by scrolling. */
function markEnds(line: HTMLElement): void {
  const { scrollLeft, clientWidth, scrollWidth, parentElement } = line
  parentElement?.toggleAttribute('data-before', scrollLeft > 1)
  parentElement?.toggleAttribute('data-after', scrollLeft + clientWidth < scrollWidth - 1)
}

/** Brings the lit button into view, in the middle, where it is not whole in it. */
function reveal(line: HTMLElement): void {
  const lit = line.querySelector<HTMLElement>('[aria-current="true"], [aria-pressed="true"]')
  if (lit) {
    const { offsetLeft: left, offsetWidth: width } = lit
    if (left < line.scrollLeft + PAGE_BUTTON || left + width > line.scrollLeft + line.clientWidth - PAGE_BUTTON) line.scrollLeft = left - (line.clientWidth - width) / 2
  }
  markEnds(line)
}

interface SidewaysProps {
  role: 'group' | 'toolbar'
  label: string
  /** which of its buttons is lit: it is brought into view as the line comes and whenever that is another */
  lit: string | null
  /** told as it comes, and when it was scrolled or has another width */
  onMoved?: (line: HTMLElement) => void
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void
  children: ReactNode
}

export function Sideways({ role, label, lit, onMoved, onKeyDown, children }: SidewaysProps) {
  const line = useRef<HTMLDivElement>(null)
  const moved = useRef(onMoved)
  useLayoutEffect(() => {
    moved.current = onMoved
  })
  const measure = useCallback((element: HTMLDivElement | null) => {
    line.current = element
    if (!element) return
    const observer = new ResizeObserver(() => {
      reveal(element)
      moved.current?.(element)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (line.current) reveal(line.current)
  }, [lit])

  // A wheel that only turns up and down moves it sideways, there being nothing else to scroll.
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (event.deltaX === 0) event.currentTarget.scrollLeft += event.deltaY
  }
  const onScroll = () => {
    if (!line.current) return
    markEnds(line.current)
    onMoved?.(line.current)
  }
  const page = (way: 1 | -1) => line.current?.scrollBy({ left: way * line.current.clientWidth * 0.7, behavior: smoothly() })
  return (
    <div className="side-view">
      <div ref={measure} className="side-line" role={role} aria-label={label} onKeyDown={onKeyDown} onWheel={onWheel} onScroll={onScroll}>
        {children}
      </div>
      {/* For a mouse without a sideways wheel; the keys walk the buttons themselves. */}
      <button type="button" className="side-page" data-way="before" tabIndex={-1} aria-hidden="true" onClick={() => page(-1)}>
        <span className="bar-chevron" />
      </button>
      <button type="button" className="side-page" data-way="after" tabIndex={-1} aria-hidden="true" onClick={() => page(1)}>
        <span className="bar-chevron" />
      </button>
    </div>
  )
}
