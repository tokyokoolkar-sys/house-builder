// v22 (SPEC v22 N3): whether the Dimensions switch is on: off by default, never saved, drawn in Plan only.
import { create } from 'zustand'

export const useDimensions = create<{ dimensions: boolean }>()(() => ({ dimensions: false }))

export const toggleDimensions = (): void => useDimensions.setState((s) => ({ dimensions: !s.dimensions }))
