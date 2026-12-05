// The door and window options: four kinds, and the R key hint.
import type { ReactNode } from 'react'
import { OptionGroup } from '../../hud/controls'
import { useUI } from '../../core/ui'
import type { OpeningPreset } from '../../core/types'
import { OPENING_LABELS } from './placement'
import './openings.css'

const icon = (children: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const ICONS: Record<OpeningPreset, ReactNode> = {
  door: icon(<path d="M5 21V4h14v17M3 21h18M15 12.5v1" />),
  doubleDoor: icon(<path d="M3 21V4h18v17M12 4v17M3 21h18M10.5 12.5v1M13.5 12.5v1" />),
  windowSmall: icon(<path d="M5 7h14v10H5zM5 12h14M12 7v10" />),
  windowTall: icon(<path d="M7 3h10v18H7zM7 12h10" />),
}

const KINDS: OpeningPreset[] = ['door', 'doubleDoor', 'windowSmall', 'windowTall']

export function OpeningOptions() {
  const kind = useUI((s) => s.openingPreset)
  const setKind = useUI((s) => s.setOpeningPreset)
  return (
    <>
      <OptionGroup label="Kind">
        <div className="opening-kinds">
          {KINDS.map((option) => {
            const selected = option === kind
            return (
              <button
                key={option}
                type="button"
                className="option-button opening-kind"
                aria-pressed={selected}
                onClick={() => setKind(option)}
              >
                {ICONS[option]}
                <span>{OPENING_LABELS[option]}</span>
              </button>
            )
          })}
        </div>
      </OptionGroup>
      <p className="opening-hint">Hover a wall to preview. R flips it.</p>
    </>
  )
}
