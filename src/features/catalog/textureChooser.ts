// v40 (SPEC v40 rules 3 and 8): which part the "Poly Haven textures" panel is open for. The panel is mounted once in the
// HUD (cards unmount and remount as the selection changes); the card row that opened it closes it when it goes.
import { create } from 'zustand'
import type { FinishPart } from '../../core/finishEdit'
import { warmSelected } from './catalogWarm'

export interface TextureChooser {
  part: FinishPart
  /** the row that opened it (closing it when that row goes) */
  owner: string
  /** the row's button, where focus goes back when the panel closes (read then: a pick swaps "Choose…" for the texture's button) */
  opener: () => HTMLElement | null
}

export const useTextureChooser = create<{ open: TextureChooser | null }>()(() => ({ open: null }))

/** The opener of a panel closed with focus to give back, until the close has rendered. */
let focusBack: (() => HTMLElement | null) | null = null

/** Opens the panel for this part, compiling the selected part's shapes ahead (rule 7) so a pick waits a frame or two. */
export function chooseTexture(part: FinishPart, owner: string, opener: () => HTMLElement | null): void {
  focusBack = null
  useTextureChooser.setState({ open: { part, owner, opener } })
  void warmSelected()
}

/** Closes the panel; focus goes back to the row's button (see returnFocus) when that is still on the page. */
export function closeTextureChooser(withFocus = true): void {
  const { open } = useTextureChooser.getState()
  if (!open) return
  focusBack = withFocus ? open.opener : null
  useTextureChooser.setState({ open: null })
}

/** After the close has rendered (the HUD's panel calls it from an effect): focus on the row's button, once. */
export function returnFocus(): void {
  const target = focusBack?.()
  focusBack = null
  if (target?.isConnected) target.focus()
}

/**
 * Whether a key pressed in the panel stays there. Its chips, tiles and × are buttons, which the house's shortcuts do not
 * treat as typing (core/keyboard isTypingTarget), so a letter or Delete there would turn or delete the selected part; a
 * combination with Ctrl, ⌘ or Alt (undo, redo) goes on.
 */
export function keyStaysInPanel(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  return !event.ctrlKey && !event.metaKey && !event.altKey
}

/** Closes the panel if this row opened it (the row is going). */
export function releaseTextureChooser(owner: string): void {
  if (useTextureChooser.getState().open?.owner === owner) closeTextureChooser(false)
}
