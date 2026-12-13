// v23 (SPEC v23 D1): whether the Sun & wind switch is on: off by default, never saved, drawn in Plan only.
import { create } from 'zustand'

export const useSiteDiagram = create<{ diagram: boolean }>()(() => ({ diagram: false }))

export const toggleSiteDiagram = (): void => useSiteDiagram.setState((s) => ({ diagram: !s.diagram }))
