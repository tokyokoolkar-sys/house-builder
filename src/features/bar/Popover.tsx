// v55 (SPEC v55 rules 36, 44 and 53): a button of the bar with a list or a picker over it or under it, one open at a time.
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { layout } from './barLayout'
import { setMenu, useBar, type BarMenu } from './barStore'
import { useLeaving } from './leaving'

/** from this much room over the bar its panels open there, away from the thing */
const FAIR_ROOM = 260
const GAP = 8

interface Room {
  up: boolean
  /** the panel's right end at the button's, where it would leave the window otherwise */
  end: boolean
  height: number
  /** from the button's end to the bar's: more than the row's margin where the bar has two rows */
  clear: number
}

/** Where a panel this wide has room beside the button. */
function roomAt(button: HTMLElement, width: number): Room {
  const own = button.getBoundingClientRect()
  const bar = (button.closest('.bar-body') ?? button).getBoundingClientRect()
  const above = bar.top - layout.ceiling
  const below = layout.view.height - bar.bottom
  const up = above >= FAIR_ROOM || above >= below
  const clear = GAP + (up ? own.top - bar.top : bar.bottom - own.bottom)
  return { up, end: own.left + width > layout.view.width - GAP, height: Math.max(160, (up ? above : below) - 2 * GAP), clear }
}

/** The panels a picker may open in turn, which belong to it: a press or the focus there does not close it. */
const belongs = (target: EventTarget | null) => target instanceof Element && target.closest('.texture-panel') !== null

interface PanelProps {
  /** a picker's name; a list has its own */
  label: string | undefined
  room: Room
  width: number
  opener: () => HTMLElement | null
  children: ReactNode
}

function Panel({ label, room, width, opener, children }: PanelProps) {
  const panel = useRef<HTMLDivElement>(null)
  useLeaving(panel, opener)
  useEffect(() => {
    const element = panel.current
    // A list starts on what is chosen; a picker on itself, so that Tab goes into it.
    const first = element?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]') ?? element
    first?.focus({ preventScroll: true })
  }, [])
  return (
    // `level-card`: the texture panel stands beside the card it was opened from.
    <div ref={panel} className="bar-pop level-card" role={label ? 'dialog' : undefined} aria-label={label} tabIndex={-1} data-up={room.up} data-end={room.end} style={{ width, maxHeight: room.height, [room.up ? 'bottom' : 'top']: `calc(100% + ${room.clear}px)` }}>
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
  const [room, setRoom] = useState<Room>({ up: true, end: false, height: 320, clear: GAP })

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

  const toggle = () => {
    if (!open && button.current) setRoom(roomAt(button.current, width))
    setMenu(open ? null : menu)
  }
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
        <Panel label={kind === 'dialog' ? label : undefined} room={room} width={width} opener={() => button.current}>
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
