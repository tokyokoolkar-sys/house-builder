// For the settings tests: the bar's swatch opened, and in it a finish, a colour and a texture taken as a hand takes them.
import { expect } from 'vitest'
import type { FinishPart } from '../../core/finishEdit'
import { NATURAL } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { CatalogTexture, ColorRef, Finish } from '../../core/types'
import { catalogEntry, loadCatalog } from '../catalog/catalogList'
import { meanHex } from '../catalog/catalogRules'
import { closeTextureChooser, useTextureChooser } from '../catalog/textureChooser'
import { setMenu } from './barStore'
import { SelectionBar } from './SelectionBar'
import { shown, type Shown } from './settingsButtons'
import { drawn } from './settingsControls'

const CUSTOM = '#123456'

/** The picker of that swatch, open. */
export function swatch(label: string): Shown {
  setMenu(null)
  const bar = shown(<SelectionBar />)
  bar.press(`Colour: ${label}`)
  expect(bar.html()).toContain(`role="dialog" aria-label="Colour: ${label}"`)
  return bar
}

export const pickFinish = (label: string, option: string) => void swatch(label).press(option)

/** One of the list, or the browser's own picker, whose colours come to stand beside the list, where they are pressed. */
export function pickColour(label: string, option: string): void {
  if (option === '(colours)') return void swatch(label).press('Forest')
  expect(swatch(label).html()).toMatch(/<input type="color"[^>]*aria-label="Custom colour"/)
  useHouse.setState(({ doc }) => ({ doc: { ...doc, customColors: [CUSTOM] } }))
  swatch(label).press(CUSTOM)
}

/** What a finish is with another kind: its colour goes along where it was the kind's own (SPEC v5). */
export const withFinish = <F extends Finish<string>>(own: F, family: FinishPart['family'], option: string): F => {
  const natural = NATURAL[family] as Record<string, ColorRef>
  const kind = option.toLowerCase()
  return { ...own, kind, color: own.color === natural[own.kind] ? natural[kind] : own.color }
}
export const withColour = <F extends Finish<string>>(own: F, option: string): F => ({ ...own, color: option === '(colours)' ? 'forest' : CUSTOM })

const [FIRST, OTHER] = ['aerial_asphalt_01', 'cracked_concrete']
const chooser = () => useTextureChooser.getState().open

/** Chosen from the panel the row opens: anew, or in place of the one it wears. */
export async function pickTexture(label: string, option: string): Promise<void> {
  await loadCatalog()
  const choose = (button: string, id: string) => {
    swatch(label).press(button)
    expect(chooser()).not.toBeNull()
    expect(chooser()!.pick(catalogEntry(id)!)).toBe('picked')
    closeTextureChooser(false)
  }
  if (option === 'Choose…') return choose('Choose…', OTHER)
  choose('Choose…', FIRST)
  choose(catalogEntry(FIRST)!.name, OTHER)
}
export const withTexture = <F extends Finish<string>>(own: F): F => ({ ...own, color: meanHex(catalogEntry(OTHER)!.mean), texture: { id: OTHER, scale: 1, turn: 0 } })

/** A finish that wears one already, for the lines there are only then. */
export const textured = <F extends Finish<string>>(own: F, change: Partial<CatalogTexture> = {}): F => ({ ...own, texture: { id: FIRST, scale: 1, turn: 0, ...change } })

export async function pressTexture(label: string, button: string): Promise<void> {
  await loadCatalog()
  swatch(label).press(button)
}
export function typeScale(label: string, scale: number): void {
  drawn.fields.clear()
  swatch(label)
  drawn.fields.get('Scale')!(scale)
}
