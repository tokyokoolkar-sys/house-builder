// SPEC v57 rules 3, 4, 8 and 9: what Door and Window have in the hand, and what they remember of what was changed by hand.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText, pasteText } from '../../core/clipboard'
import { DEFAULT_FINISH } from '../../core/finishes'
import { openingFramePart, openingLeafPart, setPartColor } from '../../core/finishEdit'
import { OPENING_PRESETS } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Opening } from '../../core/types'
import { useUI } from '../../core/ui'
import { takePart } from '../bar/barStore'
import { pickNew } from '../bar/looks'
import { CAP_TOAST } from '../catalog/catalogRules'
import { docWith } from '../walls/testDocs'
import { editOpeningGlass, editOpeningGlazing, editOpeningUnit, patchOpenings, pictureOpenings } from './edit'
import { FIRST_OPENINGS, OPENING_KEY, partInHand, readOpeningSettings, useOpeningSettings } from './openingSettings'
import { placeOpeningAt } from './placeOpening'

const doc = () => useHouse.getState().doc
const ui = () => useUI.getState()

function opening(id: string, offset: number, patch: Partial<Opening> = {}): Opening {
  return { id, wallId: 'w', offset, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), ...structuredClone(OPENING_PRESETS.windowSmall), ...patch }
}

/** What a click on the long wall places. */
let at = 8
function placed(): Opening {
  const before = new Set(Object.keys(doc().openings))
  placeOpeningAt('w', (at += 3))
  return Object.values(doc().openings).find(({ id }) => !before.has(id))!
}

beforeEach(() => {
  at = 8
  const house = docWith({ w: [0, 0, 60, 0] })
  house.openings.win = opening('win', 2)
  house.openings.door = opening('door', 5, OPENING_PRESETS.door)
  useHouse.getState().load(house)
  ui().setTool('select')
  useOpeningSettings.setState({ ...structuredClone(FIRST_OPENINGS), hand: null })
  useUI.setState({ toasts: [], viewing: null })
})

describe('the next one', () => {
  it('is Door and Wide at the very first, with double glass', () => {
    takePart('door')
    expect(placed()).toMatchObject({ width: 0.9, height: 2.1, sill: 0, fill: 'door' })
    takePart('window')
    expect(placed()).toMatchObject({ width: 1.8, height: 1.3, sill: 0.9, panes: { across: 3, down: 2 }, unit: { kind: 'double' } })
  })

  it('is the picture picked last for that name, also after the hand was empty', () => {
    pickNew('door', 'door:arch')
    pickNew('window', 'window:round')
    ui().setTool('select')
    takePart('door')
    expect(placed()).toMatchObject({ shape: 'arch', width: 1, height: 2.3 })
    takePart('window')
    expect(placed()).toMatchObject({ shape: 'round', width: 0.8 })
  })

  it('a glass wall goes up to the top of its wall, whatever its frame', () => {
    patchOpenings('win', { style: 'classic' })
    patchOpenings('win', { style: 'modern' })
    pickNew('window', 'window:glassWall')
    expect(placed()).toMatchObject({ sill: 0, height: 3, style: 'modern' })
  })

  it('a Glass door stays a Door in the hand, though it is glass (rule 4)', () => {
    pickNew('door', 'door:glass')
    expect(partInHand()).toBe('door')
    pickNew('door', 'door:open')
    expect(partInHand()).toBe('door')
    pickNew('window', 'window:glassWall')
    expect(partInHand()).toBe('window')
  })
})

describe('textures the next one takes after (v40 rule 4)', () => {
  const texture = (id: string) => ({ id, scale: 1, turn: 0 as const })
  const wearing = (id: string) => ({ kind: 'wood' as const, color: '#336655' as const, texture: texture(id) })

  it.each([
    ['none, and both come without', 16, [undefined, undefined]],
    ['one, and the frame has it', 15, [texture('new_frame'), undefined]],
    ['two', 14, [texture('new_frame'), texture('new_leaf')]],
  ])('with room for %s', (_what, uses, comes) => {
    const house = structuredClone(doc())
    for (let i = 0; i < uses; i++) house.openings[`t${i}`] = opening(`t${i}`, 40 + i, { frame: wearing(`full_${i}`) })
    useHouse.getState().load(house)
    useOpeningSettings.setState((all) => ({ door: { ...all.door, used: { ...all.door.used, frame: wearing('new_frame'), leaf: wearing('new_leaf') } } }))
    takePart('door')
    const messages = () => ui().toasts.map(({ message }) => message)
    for (let twice = 0; twice < 2; twice++) {
      const { frame, leaf } = placed()
      expect([frame.texture, leaf.texture]).toEqual(comes)
      expect([frame.color, leaf.color]).toEqual(['#336655', '#336655'])
      // Once, not at every door.
      expect(messages()).toEqual(uses > 14 ? [CAP_TOAST] : [])
    }
  })
})

describe('what is changed by hand on one is as the next of its sort has it', () => {
  it('its frame, glass, thickness and frame colour; the other sort keeps its own', () => {
    patchOpenings('win', { style: 'modern' })
    editOpeningGlass('win', { pattern: 'ribs', size: 0.03, tint: 'grey', roughness: 0.2 })
    editOpeningUnit('win', { kind: 'triple' })
    setPartColor(openingFramePart('win'), 'forest')
    takePart('window')
    expect(placed()).toMatchObject({ style: 'modern', glass: { pattern: 'ribs', tint: 'grey' }, unit: { kind: 'triple' }, frame: { color: 'forest' }, width: 1.8 })
    pickNew('door', 'door:glass')
    const door = placed()
    expect(door).not.toHaveProperty('glass')
    expect(door).toMatchObject({ unit: { kind: 'double' }, frame: DEFAULT_FINISH.frame('modern') })
  })

  it('a leaf of a door', () => {
    setPartColor(openingLeafPart('door'), 'forest')
    takePart('door')
    expect(placed().leaf.color).toBe('forest')
  })

  it('Thin is remembered too, though it is no field', () => {
    editOpeningUnit('win', { kind: 'triple' })
    editOpeningUnit('win', { kind: 'thin' })
    takePart('window')
    expect(placed()).not.toHaveProperty('unit')
  })

  it('but not its size, which a picture gives, nor what an undo brings back', () => {
    patchOpenings('win', { width: 1.1, panes: { across: 2, down: 2 } })
    editOpeningGlass('win', { pattern: 'ribs', size: 0.03, tint: 'grey', roughness: 0.2 })
    setPartColor(openingFramePart('win'), 'forest')
    useHouse.getState().undo()
    pickNew('window', 'window:small')
    expect(placed()).toMatchObject({ width: 0.8, panes: { across: 1, down: 1 }, glass: { pattern: 'ribs' }, frame: { color: 'forest' } })
  })

  const blocks = { pattern: 'blocks', size: 0.2, tint: 'clear', roughness: 0 } as const
  it('with blocks used last by a Door, the picture Sliding places a door of clear glass (rule 45)', () => {
    useOpeningSettings.setState((all) => ({ door: { ...all.door, used: { ...all.door.used, glass: blocks, glazing: 'sliding' } } }))
    pickNew('door', 'door:glass')
    expect(placed().glass).toBeUndefined()
    expect(placed().glazing).toBeUndefined()
  })

  it('a sliding door given glass blocks is a window from then on, and it is the next window that has them', () => {
    pictureOpenings('door', 'door:glass')
    editOpeningGlass('door', blocks)
    pickNew('door', 'door:glass')
    expect(placed().glass).toBeUndefined()
    takePart('window')
    expect(placed().glass).toEqual(blocks)
  })

  it('a Glass door slides, whatever the last one did', () => {
    pictureOpenings('door', 'door:glass')
    editOpeningGlazing('door', 'fixed')
    pickNew('door', 'door:glass')
    expect(placed()).not.toHaveProperty('glazing')
  })
})

describe('a pasted one', () => {
  const paste = (id: string) => pasteText(copyText(doc(), [{ kind: 'opening', id }])!.text)
  beforeEach(() => patchOpenings('win', { width: 1.1, height: 1 }))

  it('is in the hand under the name it is of, and no picture is framed for it', () => {
    takePart('door')
    paste('win')
    expect(partInHand()).toBe('window')
    expect(placed()).toMatchObject({ width: 1.1, height: 1 })
  })

  it('leaves the other name what that had, and is back with its own (fault 4 of the review)', () => {
    pickNew('door', 'door:double')
    paste('win')
    takePart('door')
    expect(placed()).toMatchObject({ fill: 'doubleDoor', width: 1.6 })
    takePart('window')
    expect(placed()).toMatchObject({ fill: 'glass', width: 1.1 })
  })

  it('is gone once a picture is picked, or the hand was empty', () => {
    paste('win')
    pickNew('window', 'window:small')
    expect(placed()).toMatchObject({ width: 0.8 })
    ui().setTool('select')
    paste('win')
    ui().setTool('select')
    takePart('window')
    expect(placed()).toMatchObject({ width: 0.8 })
  })
})

describe('kept in the browser', () => {
  it('field by field: what says nothing sensible is left out', () => {
    expect(readOpeningSettings(null)).toEqual(FIRST_OPENINGS)
    expect(readOpeningSettings('{')).toEqual(FIRST_OPENINGS)
    const { door, window } = readOpeningSettings(
      JSON.stringify({
        door: { look: 'window:round', used: { leaf: { kind: 'wood', color: 'forest' }, frame: 7 } },
        window: { look: 'window:tall', used: { style: 'gothic', glass: { pattern: 'ribs', size: 99, tint: 'grey', roughness: 0 }, unit: { kind: 'custom', mm: 30 }, glazing: 'fixed', other: 1 } },
      }),
    )
    expect(door).toEqual({ look: 'door:door', used: { unit: { kind: 'double' }, leaf: { kind: 'wood', color: 'forest' } } })
    expect(window.look).toBe('window:tall')
    expect(window.used).toMatchObject({ unit: { kind: 'custom', mm: 30 }, glazing: 'fixed', glass: { pattern: 'ribs', tint: 'grey' } })
    expect(window.used.glass!.size).toBeLessThan(1)
    expect(window.used).not.toHaveProperty('style')
    expect(window.used).not.toHaveProperty('other')
  })

  it('writes what it reads again', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => void kept.set(key, text) })
    pickNew('window', 'window:round')
    editOpeningGlass('win', { pattern: 'ribs', size: 0.03, tint: 'grey', roughness: 0.2 })
    const { door, window } = useOpeningSettings.getState()
    expect(readOpeningSettings(kept.get(OPENING_KEY)!)).toEqual({ door, window })
    expect(window).toMatchObject({ look: 'window:round', used: { glass: { pattern: 'ribs' } } })
    vi.unstubAllGlobals()
  })
})
