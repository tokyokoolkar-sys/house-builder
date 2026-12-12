// A small picture of each roof style for its button, drawn as the toolbar's icons are: one stroke on a 24 px grid.
import type { ReactNode } from 'react'
import type { RoofStyle } from '../../core/types'
import { Icon } from '../../hud/Icon'


const roofStyleIcons: Record<RoofStyle, ReactNode> = {
  flat: (
    <Icon>
      <path d="M3 9h18v3H3zM6 12v7h12v-7" />
    </Icon>
  ),
  gable: (
    <Icon>
      <path d="m3 12 9-7 9 7M6 10v9h12v-9" />
    </Icon>
  ),
  cone: (
    <Icon>
      <path d="m4 13 8-9 8 9M6 13v6h12v-6" />
    </Icon>
  ),
  hip: (
    <Icon>
      <path d="m3 12 5-6h8l5 6zM6 12v7h12v-7" />
    </Icon>
  ),
  // v17: steep sides up to the break, a shallow top above it.
  mansard: (
    <Icon>
      <path d="m4 12 2-6 4-1h4l4 1 2 6zM6 12v7h12v-7" />
    </Icon>
  ),
  shed: (
    <Icon>
      <path d="m3 11 18-5M6 10.2V19h12V7.1" />
    </Icon>
  ),
  butterfly: (
    <Icon>
      <path d="m3 6 9 4 9-4M6 7.3V19h12V7.3" />
    </Icon>
  ),
}

/** A style button's face: its picture, then its name. */
export function StyleLabel({ style, label }: { style: RoofStyle; label: string }) {
  return (
    <span className="roof-style">
      {roofStyleIcons[style]}
      {label}
    </span>
  )
}
