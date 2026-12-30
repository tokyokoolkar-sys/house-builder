// v57 (SPEC v57 rules 14 and 15): the numbers that stand at the handles now. A handle tells its number here (HandleNumber); the page
// draws them (hud/HandleNumbers) and NumberTracker moves and writes them in the frame.
import { create } from 'zustand'
import type { Point3, ValueRule } from './arrowMath'

/** What a typed number is held to: rounded to its step, brought into its range. */
export type TypedRule = Pick<ValueRule, 'min' | 'max' | 'step'>

export interface NumberProps {
  /** the handle's, as its mesh has it: "height" */
  name: string
  /** what is measured: "Height". For a screen reader, and before the number where its handle points at the eye */
  word: string
  /** always with its word: a radius among widths */
  named?: boolean
  /** where the handle stands in the world now; null: it is not there */
  at: () => Point3 | null
  /** the way off its thing: the number stands on that side */
  out: Point3
  /** where it goes while `out` points at the eye; left out: to the right */
  aside?: Point3
  /** how far from its middle the handle reaches on screen */
  reachPx?: number
  /** the size now; null: there is none to type */
  value: () => number | null
  rule?: TypedRule
  /** how the size reads */
  format?: (value: number) => string
  /** in place of the size */
  text?: () => string | null
  /** sizes offered under the field */
  picks?: readonly number[]
  /** one of many: it shows only while it is pointed at */
  quiet?: boolean
  pointed?: boolean
  held?: boolean
  /** a typed one, already rounded and in range; as a let-go drag it is one step to undo */
  onType?: (value: number) => void
  /** SPEC v57 rule 26: it is given to others too, whose size may be another: also one that is what this one has already */
  several?: boolean
}

/** half of ARROW_PX, its head and its rim: every arrow is this near the middle of what catches the pointer */
export const ARROW_REACH = 28
/** a number whose handle is no longer pointed at waits this long, so that the pointer can go over to it */
const STAYS_MS = 500

const tidy = (value: number) => Number(value.toFixed(6)) + 0

let made = 0

/** One handle's number, for as long as the handle is there. */
export class NumberEntry {
  readonly id = ++made
  props: NumberProps
  /** the page's element, its measured size, and what was last written to it */
  element: HTMLElement | null = null
  size = { width: 0, height: 0 }
  written = { text: '', move: '', shown: false }
  /** pointed at on the page, or the focus is there */
  over = false
  focused = false
  /** beside its thing, with its word, for its handle points at the eye */
  aside = false
  /** which side of its handle it stood on; null: not shown */
  turn: number | null = null
  private pointedAt = -Infinity

  constructor(props: NumberProps) {
    this.props = props
  }

  tell(props: NumberProps): void {
    this.props = props
  }

  shownBy(element: HTMLElement | null): void {
    this.element = element
    this.written = { text: '', move: '', shown: false }
    this.turn = null
  }

  /** What it says; null: nothing. */
  read(): string | null {
    const { text, value, format } = this.props
    const said = text?.()
    if (said) return said
    const size = value()
    return size === null || !format ? null : format(size)
  }

  /** The same as it stands on the page. Words of its own, "Out 0.5 m", say what it is without the handle's. */
  reads(): string | null {
    const text = this.read()
    const { word, named, text: own } = this.props
    return text !== null && (named || (this.aside && !own?.())) ? `${word} ${text}` : text
  }

  sized(width: number, height: number): void {
    this.size = { width, height }
  }

  pointAt(over: boolean): void {
    this.over = over
  }

  focusOn(focused: boolean): void {
    this.focused = focused
  }

  pointed(now: number): boolean {
    if (this.props.pointed || this.over || this.focused || useNumbers.getState().open === this) this.pointedAt = now
    return now - this.pointedAt < STAYS_MS
  }

  /** Whether one can type in it. */
  typed(): boolean {
    return this.props.onType !== undefined && this.props.value() !== null
  }

  /** A typed size, held to the limits its field has (SPEC v57 rule 14). */
  ask(size: number): void {
    const { rule, value, onType, several } = this.props
    const { min = -Infinity, max = Infinity, step = 0.01 } = rule ?? {}
    const now = value()
    // What it has already is given on as it is, not rounded.
    const next = size === now ? now : tidy(Math.min(max, Math.max(min, Math.round(size / step) * step)))
    if (several || next !== now) onType?.(next)
  }
}

interface Numbers {
  entries: readonly NumberEntry[]
  /** the one that is typed in */
  open: NumberEntry | null
}

export const useNumbers = create<Numbers>(() => ({ entries: [], open: null }))

/** Puts a number in; returns the way out. */
export function addNumber(entry: NumberEntry): () => void {
  useNumbers.setState(({ entries }) => ({ entries: [...entries, entry] }))
  return () => useNumbers.setState(({ entries, open }) => ({ entries: entries.filter((one) => one !== entry), open: open === entry ? null : open }))
}

export const openNumber = (open: NumberEntry | null): void => useNumbers.setState({ open })

let ending: (() => void) | null = null

/** The open field's: how its typing ends. A press on the house has been made, and it is not known yet of what. Null: it has ended. */
export function endTypingBy(end: (() => void) | null): void {
  ending = end
}

/** Ends the typing a press on the house is to end, if there is one. `run` has what it changes drawn before it comes back. */
export function endTyping(run: (end: () => void) => void = (end) => end()): void {
  const end = ending
  ending = null
  if (end) run(end)
}
