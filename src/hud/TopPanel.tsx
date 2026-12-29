// v57 (SPEC v57 rule 27): the one panel under the top bar, below the word that opened it, and the rows all of them are made of.
import { useCallback, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { measured } from '../features/bar/barLayout'
import { useLeaving } from '../features/bar/leaving'
import { OptionButton } from './controls'
import './topBar.css'

const place = measured('menu')

/** `from`: the word it opened from, where that is not its own name. */
export function TopPanel({ label, from = label, wide = false, children }: { label: string; from?: string; wide?: boolean; children: ReactNode }) {
  const panel = useRef<HTMLElement | null>(null)
  const settle = useCallback((element: HTMLElement | null) => {
    panel.current = element
    return place(element)
  }, [])
  useLeaving(panel, () => document.querySelector<HTMLElement>(`.top-bar [data-opens="${from}"]`))
  // Its right end is that of its word. The bar ends at the right of the window, so this stays true when the window is made wider.
  useLayoutEffect(() => {
    const bar = panel.current?.parentElement
    const word = bar?.querySelector('[aria-expanded="true"]')
    if (panel.current && bar && word) panel.current.style.setProperty('--from-right', `${Math.max(0, bar.getBoundingClientRect().right - word.getBoundingClientRect().right)}px`)
  }, [])
  return (
    <section ref={settle} className="top-panel" data-wide={wide ? '' : undefined} aria-label={label}>
      {children}
    </section>
  )
}

/** Some rows that belong together, under their name. */
export function PanelGroup({ label, children }: { label: string; children: ReactNode }) {
  const name = useId()
  return (
    <section className="top-group" aria-labelledby={name}>
      <h2 id={name}>{label}</h2>
      {children}
    </section>
  )
}

/** One setting: its name, where it does not always hold when it does, and its buttons. */
export function PanelRow({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  const name = useId()
  return (
    <div className="top-row" role="group" aria-labelledby={name}>
      <span id={name}>
        {label}
        {note ? <small>{note}</small> : null}
      </span>
      <div className="option-row">{children}</div>
    </div>
  )
}

interface SwitchRowProps {
  label: string
  on: boolean
  set: (on: boolean) => void
  /** when it holds, for one that does not always */
  note?: string
  /** it does not hold now */
  disabled?: boolean
  title?: string
}

export function SwitchRow({ label, on, set, note, disabled, title }: SwitchRowProps) {
  return (
    <PanelRow label={label} note={note}>
      <OptionButton selected={!on} disabled={disabled} title={title} onClick={() => set(false)}>
        Off
      </OptionButton>
      <OptionButton selected={on} disabled={disabled} title={title} onClick={() => set(true)}>
        On
      </OptionButton>
    </PanelRow>
  )
}
