// What the roof tool would give a new roof right now, from its options card.
import { useShallow } from 'zustand/react/shallow'
import { useUI } from '../../core/ui'
import type { NewRoofChoices } from './room'

const choicesOf = (s: ReturnType<typeof useUI.getState>): NewRoofChoices => ({
  levelId: s.activeLevelId,
  style: s.roofStyle,
  pitchDeg: s.roofPitchDeg,
  pitchDegB: s.roofPitchDegB,
  ridgeAlongFirstEdge: s.roofRidgeAlongFirstEdge,
  ...s.roofSettings,
})

export const toolChoices = (): NewRoofChoices => choicesOf(useUI.getState())

/** The same, re-rendering the caller when any of them changes. */
export const useToolChoices = (): NewRoofChoices => useUI(useShallow(choicesOf))
