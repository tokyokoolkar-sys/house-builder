// v18: whether the Clearances switch is on (SPEC v18 rule 10): off by default in every mode, never saved.
import { create } from 'zustand'

export const useClearances = create<{ clearances: boolean }>()(() => ({ clearances: false }))

export const toggleClearances = (): void => useClearances.setState((s) => ({ clearances: !s.clearances }))
