// What the roof tool would give a new roof right now, from its options card.
import { useShallow } from 'zustand/react/shallow'
import { MANSARD_OVERHANG_MAX } from '../../core/constants'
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

/**
 * The overhang a new roof is made with: the tool's own, but a new mansard holds it to MANSARD_OVERHANG_MAX (asMansard),
 * so under Mansard the card's field shows that cap, not a value the roof will not get (SPEC v19 rule 3).
 */
export const shownOverhang = ({ style, overhang }: Pick<NewRoofChoices, 'style' | 'overhang'>): number =>
  style === 'mansard' ? Math.min(overhang, MANSARD_OVERHANG_MAX) : overhang
