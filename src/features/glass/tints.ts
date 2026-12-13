// The glass tints (SPEC v21 21d): the colour each tint draws and shows on the card, and how opaque clear-path glass is.
import type { GlassTint } from '../../core/types'

export const GLASS_TINT_COLOR: Record<GlassTint, string> = { clear: '#e8f2f4', grey: '#9aa1a3', bronze: '#b58e64', green: '#9cc5a8', blue: '#8fb4cf' }
export const GLASS_TINT_OPACITY: Record<GlassTint, number> = { clear: 0.18, grey: 0.5, bronze: 0.45, green: 0.35, blue: 0.35 }
