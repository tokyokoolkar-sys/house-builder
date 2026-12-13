// The glass a pasted lone window brings to the opening tool (SPEC v21 rule U2b). The tool's next window takes it, until a
// preset is picked again. Plain state, read by placeOpeningAt.
import { create } from 'zustand'
import type { Glass } from '../../core/types'

export const useHeldGlass = create<{ glass: Glass | null }>()(() => ({ glass: null }))

export const holdGlass = (glass: Glass | null): void => useHeldGlass.setState({ glass: glass ? { ...glass } : null })
