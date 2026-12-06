// Which level panel is open, and whether a press on the level arrow is under way. Lifted out of the level
// picker so the scene can show the level's height arrow while its card is open (SPEC v7 Q2).
import { create } from 'zustand'
import type { Id } from '../core/types'

/** Which panel is open, and for which active level; it closes itself when the active level changes. */
export interface OpenPanel {
  panel: 'card' | 'add'
  levelId: Id
}

export const useLevelCard = create<{
  open: OpenPanel | null
  /** the level arrow is pressed: a press there is not "elsewhere", so the picker keeps its panel */
  held: boolean
}>()(() => ({ open: null, held: false }))

export const setLevelPanel = (open: OpenPanel | null) => useLevelCard.setState({ open })
