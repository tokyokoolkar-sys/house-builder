// v40 (SPEC v40 rules 3 and 8): what the "Poly Haven textures" panel is open for: a card's part or (v41) the paint
// brush. The panel is mounted once in the HUD (cards unmount and remount as the selection changes); the row that opened
// it closes it when it goes.
import { create } from 'zustand'
import { setPartTexture, type FinishPart, type TexturePick } from '../../core/finishEdit'
import type { FinishFamily } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { CatalogEntry } from './catalogList'
import { warmSelected } from './catalogWarm'

/** What a pick goes to: a card's part (partTarget) or the brush (features/paint). */
export interface TextureTarget {
  /** the family whose own category the panel opens on; null (the brush) opens on "Used in this house", else All */
  family: FinishFamily | null
  /** the id it wears now (its tile shows pressed), and how to hear it change */
  current: { get: () => string | undefined; subscribe: (listener: () => void) => () => void }
  /** what a pick does: 'full' (beyond the cap) toasts and keeps the panel open; anything else closes it */
  pick: (entry: CatalogEntry) => TexturePick
  /** whether opening compiles the selected part's shapes ahead (rule 7): a card's part, not the brush */
  warm: boolean
}

/** A card's part as the panel's target: a pick commits "<Part> texture" (SPEC v40 rules 3-4). */
export const partTarget = (part: FinishPart): TextureTarget => ({
  family: part.family,
  current: { get: () => part.read(useHouse.getState().doc)?.texture?.id, subscribe: useHouse.subscribe },
  pick: (entry) => setPartTexture(part, entry.id, entry.mean),
  warm: true,
})

export interface TextureChooser extends TextureTarget {
  /** the row that opened it (closing it when that row goes) */
  owner: string
  /** the row's button, where focus goes back when the panel closes (read then: a pick swaps "Choose…" for the texture's button) */
  opener: () => HTMLElement | null
}

export const useTextureChooser = create<{ open: TextureChooser | null }>()(() => ({ open: null }))

/** The opener of a panel closed with focus to give back, until the close has rendered. */
let focusBack: (() => HTMLElement | null) | null = null

/**
 * Opens the panel for a card's part or another target; for a part it compiles the selected part's shapes ahead (rule 7),
 * so a pick waits a frame or two.
 */
export function chooseTexture(what: FinishPart | TextureTarget, owner: string, opener: () => HTMLElement | null): void {
  const target = 'pick' in what ? what : partTarget(what)
  focusBack = null
  useTextureChooser.setState({ open: { ...target, owner, opener } })
  if (target.warm) void warmSelected()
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
