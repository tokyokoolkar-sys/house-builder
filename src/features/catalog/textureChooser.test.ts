// v40 (SPEC v40 rule 8): where focus goes when the "Poly Haven textures" panel closes. A pick re-renders the row (its
// "Choose…" button becomes the texture's own button), so focus goes to whatever the row's button is after that render.
import { afterEach, describe, expect, it } from 'vitest'
import { wallSidePart } from '../../core/finishEdit'
import { chooseTexture, closeTextureChooser, keyStaysInPanel, releaseTextureChooser, returnFocus, useTextureChooser } from './textureChooser'

function button(connected = true) {
  const made = { isConnected: connected, focused: 0, focus: () => void made.focused++ }
  return made
}
type Button = ReturnType<typeof button>

const part = wallSidePart('w', 'left')
const open = (opener: () => Button | null) => chooseTexture(part, 'row', opener as unknown as () => HTMLElement | null)

afterEach(() => {
  closeTextureChooser(false)
  returnFocus()
})

describe('focus back after the panel closes', () => {
  it('goes to the row’s button as it is after the close has rendered, not the one that opened it', () => {
    const choose = button()
    const current = button()
    let rowButton: Button = choose
    open(() => rowButton)
    closeTextureChooser()
    expect(useTextureChooser.getState().open).toBeNull()
    rowButton = current // the pick re-rendered the row
    returnFocus()
    expect(current.focused).toBe(1)
    expect(choose.focused).toBe(0)
  })

  it('happens once', () => {
    const b = button()
    open(() => b)
    closeTextureChooser()
    returnFocus()
    returnFocus()
    expect(b.focused).toBe(1)
  })

  it('does not happen when the row went (another selection)', () => {
    const b = button()
    open(() => b)
    releaseTextureChooser('row')
    returnFocus()
    expect(b.focused).toBe(0)
  })

  it('does not happen when the row’s button is gone from the page, or closed without it', () => {
    const gone = button(false)
    open(() => gone)
    closeTextureChooser()
    returnFocus()
    expect(gone.focused).toBe(0)
    const b = button()
    open(() => b)
    closeTextureChooser(false)
    returnFocus()
    expect(b.focused).toBe(0)
  })

  it('is dropped when the panel opens again before it ran', () => {
    const first = button()
    const second = button()
    open(() => first)
    closeTextureChooser()
    open(() => second)
    returnFocus()
    expect(first.focused + second.focused).toBe(0)
  })
})

describe('keys pressed in the panel', () => {
  const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods })

  it('stay in it: a letter, Delete or Backspace with a chip or tile focused never turns, deletes or switches tools', () => {
    for (const k of ['r', 'b', 'c', 'v', '1', 'Delete', 'Backspace', ' ', 'Enter', 'Tab', 'ArrowLeft']) expect(keyStaysInPanel(key(k))).toBe(true)
    expect(keyStaysInPanel(key('R', { shiftKey: true }))).toBe(true)
  })

  it('a deliberate combination goes on to the house (undo and redo)', () => {
    expect(keyStaysInPanel(key('z', { ctrlKey: true }))).toBe(false)
    expect(keyStaysInPanel(key('z', { metaKey: true }))).toBe(false)
    expect(keyStaysInPanel(key('x', { altKey: true }))).toBe(false)
  })
})
