// SPEC v57 rules 8, 10, 12 and 36 for Paint: every setting its card of v56 had is in its strip, and the strip says what the brush paints.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStickyKeys } from '../../core/stickyKeys'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { catalogEntry, loadCatalog } from '../catalog/catalogList'
import { meanHex } from '../catalog/catalogRules'
import { closeTextureChooser, useTextureChooser } from '../catalog/textureChooser'
import { columnPart } from '../../core/finishEdit'
import { DEFAULT_FINISH } from '../../core/finishes'
import { paintStroke, type Target } from '../paint/brush'
import { readBrush, useBrush } from '../paint/brushStore'
import { closeStrip, pressEscape, setMenu, takePart, useBar } from './barStore'
import { PAINT_PICTURES } from './partPictures'
import { press, shown } from './settingsButtons'
import { drawn } from './settingsControls'
import { allViewsOf, groupOf, LISTS } from './settingsKit'
import { Strip } from './Strip'
import { barHouse, markup, names, open } from './testBar'

vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const VIEW = 'in the hand: paint'
allViewsOf('paint', [VIEW])

const FIRST = { family: 'wall', kind: 'plaster', color: 'sage', colourOnly: false, texture: undefined } as const
const brush = () => {
  const { family, kind, color, colourOnly, texture } = useBrush.getState()
  return { family, kind, color, colourOnly, texture }
}
const strip = () => markup(<Strip />)
const framed = () => /data-look="([^"]*)"[^>]*aria-current="true"/.exec(strip())?.[1] ?? null
const ASPHALT = 'aerial_asphalt_01'
const texture = () => ({ id: ASPHALT, scale: 1, turn: 0, color: meanHex(catalogEntry(ASPHALT)!.mean) }) as const

beforeEach(async () => {
  await loadCatalog()
  open(barHouse())
  useBrush.setState(FIRST)
  takePart('paint')
})
afterEach(() => closeTextureChooser(false))

/** Each line of the card, by its group: pressed in the strip, and what the brush is then. */
const PLACES: Record<string, (option: string) => void> = {
  Colour(option) {
    const head = shown(<Strip />)
    head.press('Colour')
    if (option === '(colours)') {
      head.press('Forest')
      return expect(brush()).toEqual({ ...FIRST, color: 'forest' })
    }
    // The browser's own picker; what it gave the house stands beside the list.
    expect(head.html()).toMatch(/<input type="color"[^>]*aria-label="Custom colour"/)
    useHouse.getState().commit('Painted', (draft) => void (draft.customColors = ['#123456']))
    head.press('#123456')
    expect(brush()).toEqual({ ...FIRST, color: '#123456' })
  },
  Texture() {
    press(<Strip />, 'Texture…')
    expect(useTextureChooser.getState().open!.pick(catalogEntry(ASPHALT)!)).toBe('picked')
    expect(brush()).toEqual({ ...FIRST, texture: texture() })
  },
  'Colour only <checkbox>'() {
    press(<Strip />, 'Colour only')
    expect(brush()).toEqual({ ...FIRST, colourOnly: true })
    press(<Strip />, 'Colour only')
    expect(brush()).toEqual(FIRST)
  },
  Pick() {
    press(<Strip />, 'Pick')
    expect(useStickyKeys.getState().pick).toBe(true)
    expect(strip()).toContain('Click what the finish is to be taken from.')
  },
}
const lines = Object.entries(LISTS[VIEW]).flatMap(([key, options]) => options.map((option): [string, string] => [groupOf(key), option]))

describe(VIEW, () => {
  it.each(lines)('%s: %s', (group, option) => {
    if (!group.startsWith('Finish > ')) return PLACES[group === 'card' ? option : group](option)
    const { look, name } = PAINT_PICTURES.find((picture) => `Finish > ${picture.group}` === group && picture.name.startsWith(option))!
    useBrush.setState({ colourOnly: true, kind: 'none' })
    press(<Strip />, name)
    const { family, kind, colourOnly } = brush()
    expect([`${family}:${kind}`, colourOnly, framed()]).toEqual([look, false, look])
  })
})

describe('the strip', () => {
  it('is called Paint, has the five names to go to, and says how', () => {
    const html = strip()
    expect(html).toContain('<h2>Paint</h2>')
    expect(html).toContain('Click one side of a wall')
    expect(names(html).slice(0, 5)).toEqual(['Walls', 'Floors', 'Roofs', 'Trim', 'Stairs'])
  })

  it('frames the finish the brush paints, whose colour it keeps', () => {
    expect(framed()).toBe('wall:plaster')
    press(<Strip />, 'Brick')
    expect(brush()).toEqual({ ...FIRST, kind: 'brick' })
  })

  it('frames none while a texture is in the hand, and a picture puts that away', () => {
    useBrush.setState({ texture: texture() })
    expect(framed()).toBeNull()
    const buttons = names(strip())
    for (const gone of ['Colour', 'Colour only', 'Texture…']) expect(buttons).not.toContain(gone)
    press(<Strip />, PAINT_PICTURES[0].name)
    expect([framed(), brush()]).toEqual(['wall:plaster', FIRST])
  })

  it('has all of a texture under its own button', () => {
    useBrush.setState({ texture: texture() })
    const head = shown(<Strip />)
    const name = `Texture: ${catalogEntry(ASPHALT)!.name}`
    head.press(name)
    head.press('Turn 90°')
    head.press('Off')
    drawn.fields.get('Scale')!(2)
    expect(brush().texture).toEqual({ ...texture(), turn: 1, hex: false, scale: 2 })
    head.press('Remove')
    expect(brush()).toEqual(FIRST)
    // Not open over the next one either.
    useBrush.setState({ texture: texture() })
    expect(head.html()).not.toContain('role="dialog"')
  })

  it('its picker stays open while a message comes, and closes with Esc and with the strip', () => {
    press(<Strip />, 'Colour')
    useUI.getState().toast('Something')
    expect(strip()).toContain('role="dialog"')
    expect(pressEscape(false)).toBe(true)
    expect([strip().includes('role="dialog"'), useBar.getState().part]).toEqual([false, 'paint'])
    press(<Strip />, 'Colour')
    closeStrip()
    takePart('paint')
    expect(strip()).not.toContain('role="dialog"')
  })

  it('a finish or a texture that is chosen puts Pick out, or the next click would take another up in its place', () => {
    press(<Strip />, 'Pick')
    press(<Strip />, 'Brick')
    expect([useStickyKeys.getState().pick, framed(), strip().includes('Click one side of a wall')]).toEqual([false, 'wall:brick', true])
    press(<Strip />, 'Pick')
    press(<Strip />, 'Texture…')
    expect(useTextureChooser.getState().open!.pick(catalogEntry(ASPHALT)!)).toBe('picked')
    expect([useStickyKeys.getState().pick, brush().texture]).toEqual([false, texture()])
  })

  it('goes on standing once the hand is empty, and a picture takes the brush again', () => {
    pressEscape(false)
    expect([useUI.getState().tool, strip().includes('Pick one to paint with it.'), names(strip()).includes('Colour')]).toEqual(['select', true, false])
    press(<Strip />, 'Oak')
    expect([useUI.getState().tool, framed()]).toEqual(['paint', 'floor:oak'])
  })

  it('a picker of a thing in the bar is not one of the strip’s', () => {
    setMenu('column')
    useUI.getState().toast('Something')
    expect(useBar.getState().menu).toBeNull()
  })
})

it('what the pictures arm is what a stroke paints', () => {
  const house = barHouse()
  house.columns.c = { id: 'c', levelId: house.levels[0].id, at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 3, finish: DEFAULT_FINISH.steel() }
  open(house)
  takePart('paint')
  press(<Strip />, 'Wood trim')
  const target: Target = { key: 'c', part: 'top', finish: columnPart('c'), selection: { kind: 'column', id: 'c' } }
  paintStroke([target], useBrush.getState())
  expect(useHouse.getState().doc.columns.c.finish).toEqual({ kind: 'wood', color: 'sage' })
})

describe('the brush as it was used last (rule 9)', () => {
  const kept = (own: object) => readBrush(JSON.stringify(own))

  it('comes back whole', () => {
    const own = { family: 'floor', kind: 'oak', color: '#123456', colourOnly: true, texture: { ...texture(), hex: false } }
    expect(kept(own)).toEqual(own)
    expect(kept(FIRST)).toEqual(FIRST)
  })

  it.each([
    ['nothing', null],
    ['no text of ours', '['],
    ['a list', '[1]'],
    ['what it never was', JSON.stringify({ family: 'wall', kind: 'toString', color: 'mud', colourOnly: 'yes', texture: 'red' })],
    ['a family there is none of', JSON.stringify({ family: '__proto__', kind: 'x', texture: { id: '../x', scale: 1, turn: 0, color: '#ffffff' } })],
  ])('is as at first after %s', (_, text) => expect(readBrush(text)).toEqual(FIRST))

  it('what is right of it is kept beside what is not', () => {
    expect(kept({ family: 'roof', kind: 'shingle', color: 7 })).toEqual({ ...FIRST, family: 'roof', kind: 'shingle' })
  })
})
