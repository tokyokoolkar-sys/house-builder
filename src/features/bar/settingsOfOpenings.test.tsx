// SPEC v57 rule 36 for doors and windows: every setting their cards of v56 had can still be reached (settingsKit).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GLASS_UNIT_KINDS, OPENING_PRESETS, PALETTE_COLORS } from '../../core/constants'
import { patched } from '../../core/editEach'
import { openingFramePart, openingLeafPart, setPartColor, setPartKind, type FinishPart } from '../../core/finishEdit'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Glass, HouseDoc, Opening, OpeningPreset, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { FinishPicker } from '../../hud/FinishPicker'
import { rectangularOf } from '../glass/blockChoice'
import { glassOfItem } from '../glass/glassModel'
import { OpeningArrows } from '../openings/OpeningArrows'
import { placedOf } from '../openings/edit'
import { FIRST_OPENINGS, useOpeningSettings } from '../openings/openingSettings'
import { placeOpeningAt } from '../openings/placeOpening'
import { ResizeHandles } from '../openings/ResizeHandles'
import { cardPatch } from '../openings/spec'
import { opposite, outsideSide } from '../walls/thickness'
import { docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { numberOf } from '../../scene/arrowTestKit'
import { takePart } from './barStore'
import { barThingOf } from './barThing'
import { coloursOf } from './colours'
import { pickChange, pickNew, thingPictures } from './looks'
import { OpeningMore } from './OpeningMore'
import { drawn } from './settingsControls'
import { allViewsOf, expectLoose, FIRST_ROWS, groupOf, LISTS, pressIn, testCards, typeIn, type Loose, type Setting as Kit } from './settingsKit'
import { Strip } from './Strip'
import { markup, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const opening = () => doc().openings.o

/** The card of v56: what was pressed goes through its rules, the middle stays, and a frame nobody coloured goes with its style. */
function oldCard(own: Opening, patch: Partial<OpeningSpec>): Opening {
  const { spec } = cardPatch(placedOf(own).spec, patch)
  const rest = patched(own, { shape: undefined, rise: undefined })
  const isDefault = JSON.stringify(own.frame) === JSON.stringify(DEFAULT_FINISH.frame(own.style))
  return { ...rest, ...spec, ...(spec.style !== own.style && isDefault && { frame: DEFAULT_FINISH.frame(spec.style) }) }
}

type Setting = Kit<Opening>

const GLASS: Partial<Opening> = { fill: 'glass' }
const RIBS: Glass = { pattern: 'ribs', size: 0.02, tint: 'clear', roughness: 0 }

const more = <OpeningMore id="o" />

let rig: Rig | null = null
/** A number typed at a handle. */
async function typeAt(handle: string, value: number) {
  rig = await mountScene(<><OpeningArrows /><ResizeHandles /></>) // prettier-ignore
  await act(async () => numberOf(handle).ask(value))
}

const inMore = (group: string, ready: Partial<Opening>, names: Record<string, string>, old: Setting['old'], as = group): Setting => ({
  place: `More, ${as}`,
  ready,
  set: (option) => pressIn(more, as, names[option] ?? option),
  old,
})
const isDoor = ({ fill }: Opening) => fill === 'door' || fill === 'doubleDoor'
const same = (words: readonly string[]) => Object.fromEntries(words.map((word) => [word, word]))
const lower = <Value extends string>(word: string) => (word === 'Double door' ? 'doubleDoor' : word.toLowerCase()) as Value
/** What it had already was no change. */
const glassOf = (patch: Partial<Glass>): Setting['old'] => (own) => {
  const now = glassOfItem(own)
  const next = { ...now, ...patch }
  return JSON.stringify(now) === JSON.stringify(next) ? own : { ...own, glass: next }
}

/** The colour picker is the one the card had, for the same part of the opening. */
const colour = (what: string, set: (part: FinishPart, option: string) => void): Setting => ({
  place: `the bar's colours, ${what}`,
  // A bare hole had them once it was filled.
  ready: ({ fill }) => (fill === 'none' ? GLASS : {}),
  set: (option) => {
    const [{ part }] = coloursOf(doc(), { kind: 'opening', id: 'o' }, {})
    set(part, option)
  },
  old: (own, option) => {
    const before = doc()
    set(isDoor(own) ? openingLeafPart('o') : openingFramePart('o'), option)
    const made = opening()
    useHouse.getState().load(before)
    return made
  },
})
const picker = () => {
  drawn.fields.clear()
  const [{ part }] = coloursOf(doc(), { kind: 'opening', id: 'o' }, {})
  return markup(<FinishPicker parts={[{ key: 'x', label: 'x', part }]} />)
}

const PICTURES: Record<string, [name: string, preset: OpeningPreset]> = {
  Door: ['Door', 'door'],
  'Double door': ['Double door', 'doubleDoor'],
  'Small window': ['Small window', 'windowSmall'],
  'Tall window': ['Tall window', 'windowTall'],
  'Glass wall': ['Glass wall', 'glassWall'],
}
const withTexture: Partial<Opening> = { fill: 'glass', frame: { ...DEFAULT_FINISH.frame('classic'), texture: { id: 'aerial_asphalt_01', scale: 1, turn: 0 } } }

const OPENING: Record<string, Setting> = {
  Preset: {
    place: 'Change this, a picture',
    set: (option) => {
      const thing = barThingOf(doc(), { kind: 'opening', id: 'o' }, [])!
      const picture = thingPictures(doc(), thing).find(({ name }) => name === PICTURES[option][0])!
      pickChange(thing, picture.look)
    },
    // Rule 9 keeps its frame, thin or classic, which the old preset set back to classic; a glass wall goes up to the top of its wall.
    old: (own, option) => {
      const rest = patched(own, { shape: undefined, rise: undefined })
      return { ...rest, ...structuredClone(OPENING_PRESETS[PICTURES[option][1]]), style: own.style, ...(option === 'Glass wall' && { height: 3 }) }
    },
  },
  Fill: inMore('Fill', {}, same(['Hole', 'Door', 'Double door', 'Glass']), (own, option) => oldCard(own, { fill: option === 'Hole' ? 'none' : lower(option) }), 'Filling'),
  Shape: inMore('Shape', {}, { Rect: 'Straight', Arch: 'Arched', Round: 'Round' }, (own, option) => oldCard(own, { shape: lower(option) })),
  Width: {
    place: 'the number at a side',
    ready: { shape: undefined },
    set: () => typeAt('resize-end', 1.3),
    // A number at a side moves that side, as pulling it does, where the card had moved both.
    old: (own) => ({ ...oldCard(own, { width: 1.3 }), offset: own.offset + (1.3 - own.width) / 2 }),
  },
  Height: { place: 'the number at the head', ready: { shape: undefined }, set: () => typeAt('head', isDoor(opening()) ? 2.2 : 1.5), old: (own) => oldCard(own, { height: isDoor(own) ? 2.2 : 1.5 }) },
  // A door stands on the floor: the card refused any other for it, and it has no number there.
  Sill: { place: 'the number at the bottom', set: () => (isDoor(opening()) ? false : typeAt('sill', 0.4)), old: (own) => (isDoor(own) ? own : oldCard(own, { sill: 0.4 })) },
  Rise: { place: 'the number where the arch springs', ready: { shape: 'arch', rise: 0.2 }, set: () => typeAt('rise', 0.3), old: (own) => oldCard(own, { rise: 0.3 }) },
  Diameter: {
    place: 'the number at the head',
    ready: { ...GLASS, shape: 'round', width: 0.8, height: 0.8 },
    set: () => typeAt('head', 1.1),
    old: (own) => oldCard(own, { width: 1.1, height: 1.1 }),
  },
  Style: inMore('Style', GLASS, { Classic: 'Classic', Modern: 'Thin' }, (own, option) => oldCard(own, { style: lower(option) }), 'Frame'),
  'Panes across': inMore('Panes across', { ...GLASS, width: 3, shape: undefined }, {}, (own, option) => oldCard(own, { panes: { ...own.panes, across: Number(option) } })),
  'Panes down': inMore('Panes down', { ...GLASS, height: 2, sill: 0.4, shape: undefined }, {}, (own, option) => oldCard(own, { panes: { ...own.panes, down: Number(option) } })),
  Pattern: inMore('Pattern', GLASS, {}, (own, option) => glassOf({ pattern: lower(option) })(own, option)),
  Tint: inMore('Tint', GLASS, {}, (own, option) => glassOf({ tint: lower(option) })(own, option)),
  Frosted: { place: 'More, Frosted', ready: GLASS, set: () => typeIn(more, 'Frosted', 0.4), old: glassOf({ roughness: 0.4 }) },
  Size: { place: 'More, Size', ready: { ...GLASS, glass: RIBS }, set: () => typeIn(more, 'Size', 5), old: glassOf({ size: 0.05 }) },
  Block: inMore('Block', { ...GLASS, glass: { ...RIBS, pattern: 'blocks', size: 0.2 } }, {}, (own, option) => (option === 'Square' ? own : { ...own, glass: rectangularOf(own.glass!) })),
  Joint: {
    place: 'More, Joint',
    ready: { ...GLASS, glass: rectangularOf({ ...RIBS, pattern: 'blocks', size: 0.2 }) },
    set: () => typeIn(more, 'Joint', 8),
    old: (own) => ({ ...own, glass: { ...own.glass!, block: { ...own.glass!.block!, joint: 0.008 } } }),
  },
  Thickness: inMore('Thickness', GLASS, {}, (own, option) => {
    const kind = GLASS_UNIT_KINDS.find((one) => one === option.toLowerCase())!
    return patched(own, { unit: kind === 'thin' ? undefined : kind === 'custom' ? { kind, mm: 10 } : { kind } })
  }),
  Opens: inMore('Opens', { ...GLASS, sill: 0, height: 2.1 }, {}, (own, option) => (option === 'Fixed' ? { ...own, glazing: 'fixed' } : own)),
  Depth: inMore('Depth', {}, {}, (own, option) => {
    const outside = outsideSide(doc(), doc().walls.w)
    const depth = { Outside: outside, Inside: outside && opposite(outside), Left: 'left', Right: 'right', Middle: null }[option]
    return patched(own, { depth: (depth ?? undefined) as Opening['depth'] })
  }),
  Part: {
    place: 'the bar, a colour each',
    ready: { fill: 'door', sill: 0, height: 2.1, shape: undefined },
    set: (option) => {
      const { part } = coloursOf(doc(), { kind: 'opening', id: 'o' }, {}).find(({ label }) => label === option)!
      setPartColor(part, 'forest')
    },
    old: (own, option) => (option === 'Door' ? { ...own, leaf: { ...own.leaf, color: 'forest' } } : { ...own, frame: { ...own.frame, color: 'forest' } }),
  },
  Finish: colour('Finish', (part, option) => {
    expect(picker()).toContain(`<span>${option}</span>`)
    setPartKind(part, lower(option))
  }),
  Colour: colour('Colour', (part) => {
    const html = picker()
    expect(html.match(/class="finish-chip"/g)!.length).toBeGreaterThanOrEqual(PALETTE_COLORS.length)
    expect(html).toContain('aria-label="Custom colour"')
    setPartColor(part, '#123456')
  }),
  Texture: colour('Texture', () => expect(picker()).toContain('Choose…')),
  // Shown once the list of textures is there (TextureRow): the same row of the same picker, whose other lines are looked at above.
  'Hex tiling': { ...colour('Texture', () => expect(picker()).toContain('Choose another texture')), ready: withTexture },
  Scale: { ...colour('Texture, Scale', () => expect((picker(), drawn.fields.has('Scale'))).toBe(true)), ready: withTexture },
}
/** Its first rows, and the two buttons of a texture. */
const LOOSE: Record<string, Loose<Opening>> = {
  ...FIRST_ROWS,
  'Turn 90°': { place: picker, ready: withTexture },
  Remove: { place: picker, ready: withTexture },
}

/** A room, so that its walls have an outside, or a wall by itself. */
function house(room: boolean, spec: Partial<Opening>, bulge = 0): HouseDoc {
  const house = room ? docWith({ w: [0, 0, 8, 0], e: [8, 0, 8, 6], s: [8, 6, 0, 6], n: [0, 6, 0, 0] }) : docWith({ w: [0, 0, 8, 0] })
  house.walls.w.bulge = bulge
  const { width, height, sill, fill, style, panes } = OPENING_PRESETS.windowSmall
  house.openings.o = { id: 'o', wallId: 'w', offset: 4, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), width, height, sill, fill, style, panes: { ...panes }, ...structuredClone(spec) }
  return house
}
const HOUSES: Record<string, HouseDoc> = {
  door: house(true, OPENING_PRESETS.door),
  'double door': house(false, OPENING_PRESETS.doubleDoor),
  'bare hole': house(false, { ...OPENING_PRESETS.windowSmall, fill: 'none' }),
  window: house(true, OPENING_PRESETS.windowSmall),
  'low window': house(true, { ...OPENING_PRESETS.windowSmall, sill: 0, height: 2.1 }),
  'round window': house(false, { ...OPENING_PRESETS.windowSmall, shape: 'round' }),
  'arched window': house(false, { ...OPENING_PRESETS.windowTall, shape: 'arch' }),
  'window in a curved wall': house(false, OPENING_PRESETS.windowSmall, 1),
}
const TWO = 'two windows'
const IN_THE_HAND = 'in the hand: opening'

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

allViewsOf('openings', [...Object.keys(HOUSES), TWO, IN_THE_HAND])

testCards({ houses: HOUSES, of: (house) => house.openings.o, now: opening, open: (house) => open(house, { kind: 'opening', id: 'o' }), settings: OPENING, loose: LOOSE })

it.each(LISTS[TWO].card)('two windows: %s', (option) => {
  const two = structuredClone(HOUSES.window)
  two.openings.p = { ...structuredClone(two.openings.o), id: 'p', offset: 6 }
  open(two, { kind: 'opening', id: 'p' }, { kind: 'opening', id: 'o' })
  expectLoose(option, LOOSE as Record<string, Loose<never>>)
})

describe('a door or window in the hand', () => {
  beforeEach(() => {
    useOpeningSettings.setState({ ...FIRST_OPENINGS, hand: null })
    open(house(true, {}))
  })

  it.each(LISTS[IN_THE_HAND]['card: Preset'])('Preset: %s, a picture', (option) => {
    const [name, preset] = PICTURES[option]
    const part = preset === 'door' || preset === 'doubleDoor' ? 'door' : 'window'
    takePart(part)
    const thing = barThingOf(doc(), { kind: 'opening', id: 'o' }, [])!
    pickNew(part, thingPictures(doc(), thing).find((picture) => picture.name === name)!.look)
    placeOpeningAt('w', 6.2)
    const placed = Object.values(doc().openings).find(({ id }) => id !== 'o')
    expect(placed ?? useUI.getState().toasts).toMatchObject({ ...OPENING_PRESETS[preset], ...(preset === 'glassWall' && { height: 3 }) })
  })

  it('Turn', () => {
    takePart('window')
    expect(markup(<Strip />)).toContain('Turn')
  })

  // Rule 12: nothing but the way it is turned is asked before placing.
  it('all else of its card is set on the placed one, which stays as the next is to be', () => {
    const rest = Object.keys(LISTS[IN_THE_HAND]).filter((key) => key !== 'card' && key !== 'card: Preset')
    expect(rest.filter((key) => !OPENING[groupOf(key)])).toEqual([])
  })
})
