// v23 (SPEC v23 D2): whether the challenge brief card is showing. UI state only: never saved, and off until a challenge
// is started or its Brief button is pressed.
import { create } from 'zustand'

export const useBrief = create<{ open: boolean }>()(() => ({ open: false }))

export const showBrief = (): void => useBrief.setState({ open: true })
export const hideBrief = (): void => useBrief.setState({ open: false })
