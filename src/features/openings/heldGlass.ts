// The glass a pasted lone window brings to the opening tool (SPEC v21 rule U2b). The tool's next window takes it, until the
// tool is left, a new copy is made, or a preset is picked again. Plain state, read by placeOpeningAt.
import { create } from 'zustand'
import type { Glass } from '../../core/types'
import { useUI } from '../../core/ui'

export const useHeldGlass = create<{ glass: Glass | null }>()(() => ({ glass: null }))

export const holdGlass = (glass: Glass | null): void => useHeldGlass.setState({ glass: glass ? { ...glass } : null })

// Leaving the opening tool (Escape included) lets the glass go, so a window placed later starts at the default.
useUI.subscribe((state, previous) => {
  if (previous.tool === 'opening' && state.tool !== 'opening') holdGlass(null)
})
