// v55 (SPEC v55 rules 36, 44 and 53): a button of the bar with a list or a picker beside it, one open at a time.
import { useEffect, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { layout, thingOutline } from './barLayout'
import { setMenu, useBar, type BarMenu } from './barStore'
import { useLeaving } from './leaving'
import { panelPlace } from './panelPlace'

/** the texture panel's, and what it keeps between it and the picker, and to the window's edge (catalog/texture.css) */
const TEXTURE_WIDTH = 440
const TEXTURE_GAP = 12
const EDGE = 16

/** Puts a panel where it covers least of the bar's thing (rule 44), and says where a texture panel has room beside it. */
function place(panel: HTMLElement, button: HTMLElement): void {
  const slot = panel.offsetParent
  const hud = panel.closest<HTMLElement>('.hud')
  if (!slot || !hud) return
  const { style } = panel
  // As high as it would like to be, and not as it is while it grows in.
  style.maxHeight = ''
  const size = { width: panel.offsetWidth, height: panel.offsetHeight }
  const { width, height } = layout.view
  const own = button.getBoundingClientRect()
  const { left, top, bottom, up } = panelPlace({
    button: own,
    bar: (button.closest('.bar') ?? button).getBoundingClientRect(),
    panel: size,
    free: { left: layout.left, top: layout.ceiling, right: width, bottom: Math.min(layout.floor, height) },
    thing: thingOutline(),
  })
  // It goes along with the bar, held by the edge it grows from: what it holds may change its height.
  const from = slot.getBoundingClientRect()
  style.left = `${left - from.left}px`
  style.top = up ? '' : `${top - from.top}px`
  style.bottom = up ? `${from.bottom - bottom}px` : ''
  style.maxHeight = `${bottom - top}px`
  // It grows in from its button (rule 53).
  style.transformOrigin = `${(own.left + own.right) / 2 - left}px ${(own.top + own.bottom) / 2 - top}px`
  // The texture panel stands on the side with more room.
  const right = left + size.width
  const [before, after] = [left - layout.left, width - right].map((room) => Math.min(TEXTURE_WIDTH, room - TEXTURE_GAP - EDGE))
  const wide = Math.max(before, after)
  hud.style.setProperty('--beside-pop', `${after >= before ? right + TEXTURE_GAP : left - TEXTURE_GAP - wide}px`)
  hud.style.setProperty('--beside-pop-width', `${wide}px`)
}

/** The panels a picker may open in turn, which belong to it: a press or the focus there does not close it. */
const belongs = (target: EventTarget | null) => target instanceof Element && target.closest('.texture-panel') !== null

interface PanelProps {
  /** a picker's name; a list has its own */
  label: string | undefined
  width: number
  opener: RefObject<HTMLElement | null>
  children: ReactNode
}

function Panel({ label, width, opener, children }: PanelProps) {
  const panel = useRef<HTMLDivElement>(null)
  useLeaving(panel, () => opener.current)
  useLayoutEffect(() => {
    if (panel.current && opener.current) place(panel.current, opener.current)
  }, [opener])
  useEffect(() => {
    const element = panel.current
    // A list starts on what is chosen; a picker on itself, so that Tab goes into it.
    const first = element?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]') ?? element
    first?.focus({ preventScroll: true })
  }, [])
  return (
    // `level-card`: the texture panel stands beside the card it was opened from.
    <div ref={panel} className="bar-pop level-card" role={label ? 'dialog' : undefined} aria-label={label} tabIndex={-1} style={{ width }}>
      {children}
    </div>
  )
}

interface PopoverProps {
  menu: BarMenu
  /** what the panel is: a short list, or a picker */
  kind: 'menu' | 'dialog'
  /** the button's name */
  label: string
  className: string
  width: number
  /** what the button shows */
  face: ReactNode
  children: ReactNode
}

export function Popover({ menu, kind, label, className, width, face, children }: PopoverProps) {
  const open = useBar((s) => s.menu === menu)
  const slot = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // A press anywhere else closes it, one on the scene or the wheel over it too: the bar goes along with the camera.
  useEffect(() => {
    if (!open) return
    const away = (event: Event) => {
      if (!slot.current?.contains(event.target as Node) && !belongs(event.target)) setMenu(null)
    }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('wheel', away, { capture: true, passive: true })
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('wheel', away, true)
    }
  }, [open])

  const toggle = () => setMenu(open ? null : menu)
  const onKeyDown = (event: KeyboardEvent) => {
    if (open || kind !== 'menu' || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return
    event.preventDefault()
    toggle()
  }
  // Tab out of it closes it, as a press elsewhere does.
  const onBlur = (event: FocusEvent) => {
    if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && !belongs(event.relatedTarget)) setMenu(null)
  }
  return (
    <div ref={slot} className="bar-slot" onBlur={onBlur}>
      <button ref={button} type="button" className={className} aria-haspopup={kind} aria-expanded={open} aria-label={label} title={label} onClick={toggle} onKeyDown={onKeyDown}>
        {face}
      </button>
      {open ? (
        <Panel label={kind === 'dialog' ? label : undefined} width={width} opener={button}>
          {children}
        </Panel>
      ) : null}
    </div>
  )
}

/** The next of `count` things from `at` for an arrow key, Home or End, round and round; null for any other key. */
const STEPS: Record<string, (at: number, count: number) => number> = {
  ArrowDown: (at, count) => (at + 1) % count,
  ArrowUp: (at, count) => (at - 1 + count) % count,
  Home: () => 0,
  End: (_at, count) => count - 1,
}

interface ChoicesProps<Value extends string> {
  label: string
  value: Value
  choices: readonly { value: Value; label: string }[]
  onPick: (value: Value) => void
}

/** A short list to pick one from; picking closes it. */
export function Choices<Value extends string>({ label, value, choices, onPick }: ChoicesProps<Value>) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
    const next = STEPS[event.key]?.(rows.indexOf(document.activeElement as HTMLElement), rows.length)
    if (next === undefined) return
    event.preventDefault()
    rows[next].focus()
  }
  return (
    <div role="menu" aria-label={label} className="bar-choices" onKeyDown={onKeyDown}>
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          role="menuitemradio"
          aria-checked={choice.value === value}
          tabIndex={-1}
          className="bar-choice"
          onClick={() => {
            onPick(choice.value)
            setMenu(null)
          }}
        >
          {choice.label}
        </button>
      ))}
    </div>
  )
}
