// v57 (SPEC v57 rules 3, 4, 8 and 9): Door and Window, two names on one tool. What each has in the hand: the picture taken last, and glass,
// frame and leaf as they were used last, kept in this browser under a key of their own and never in the house file.
import { create } from 'zustand'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLevel } from '../../core/levels'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { Opening, OpeningPreset, OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { DOOR_PICTURES, WINDOW_PICTURES } from '../bar/partPictures'
import { holdGlass, useHeldGlass } from './heldGlass'
import { FIRST_UNIT, rememberUnit } from './lastUnit'
import { lookOf, lookOfOpening, partOfLook, sliding, specOfLook, type OpeningLook, type OpeningPart } from './openingLook'

/** What a picture does not say of the next one: what is changed by hand on a thing counts as used. */
const FIELDS = ['style', 'glass', 'glazing', 'unit', 'frame', 'leaf'] as const satisfies readonly (keyof Opening)[]
export type UsedLast = Partial<Pick<Opening, (typeof FIELDS)[number]>>

export interface PartSettings {
  look: OpeningLook
  /** one that is missing is as the picture has it, or as every first one is */
  used: UsedLast
}

export interface OpeningSettings {
  door: PartSettings
  window: PartSettings
  /** the name in the hand, as long as the tool holds the very spec it put there: a pasted one is told by what it is */
  hand: { part: OpeningPart; spec: OpeningSpec } | null
}

export const OPENING_KEY = 'house-builder:opening'

/** v57 rule 9: the very first of each. v34: the first glass unit is Double. */
export const FIRST_OPENINGS: Pick<OpeningSettings, OpeningPart> = {
  door: { look: 'door:door', used: { unit: FIRST_UNIT } },
  window: { look: 'window:wide', used: { unit: FIRST_UNIT } },
}

/** Whether a house file could say this of an opening, and what it reads then. */
function readField<Field extends keyof UsedLast>(field: Field, value: unknown): UsedLast[Field] {
  if (value === undefined) return undefined
  const plaster = { kind: 'plaster', color: 'chalk' }
  const wall = { id: 'w', levelId: GROUND_LEVEL_ID, a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, bulge: 0, finish: { left: plaster, right: plaster } }
  const opening = { ...specOfLook('window:small'), id: 'o', wallId: 'w', offset: 2, flip: false, frame: DEFAULT_FINISH.frame('classic'), leaf: DEFAULT_FINISH.leaf(), [field]: value }
  const doc = parseDoc(JSON.stringify({ ...emptyDoc(), walls: { w: wall }, openings: { o: opening } }))
  return doc instanceof Error ? undefined : (doc.openings.o[field] as UsedLast[Field])
}

/** What was kept, field by field: one that says nothing sensible is left out. */
export function readOpeningSettings(text: string | null): Pick<OpeningSettings, OpeningPart> {
  let kept: Partial<Record<OpeningPart, { look?: unknown; used?: Record<string, unknown> }>> | null
  try {
    kept = JSON.parse(text ?? 'null')
  } catch {
    kept = null
  }
  const read = (part: OpeningPart): PartSettings => {
    const own = kept?.[part]
    const look = (part === 'door' ? DOOR_PICTURES : WINDOW_PICTURES).map((picture) => `${part}:${picture.look}` as OpeningLook).find((one) => one === own?.look)
    const used = own?.used && typeof own.used === 'object' ? own.used : null
    if (!used) return { ...FIRST_OPENINGS[part], look: look ?? FIRST_OPENINGS[part].look }
    const fields = FIELDS.flatMap((field) => {
      const value = readField(field, used[field])
      return value === undefined ? [] : [[field, value]]
    })
    return { look: look ?? FIRST_OPENINGS[part].look, used: { unit: FIRST_UNIT, ...Object.fromEntries(fields) } }
  }
  return { door: read('door'), window: read('window') }
}

/** Merely touching localStorage can throw (some browsers block it): then the first ones it is, for this page. */
function keptText(): string | null {
  try {
    return globalThis.localStorage?.getItem(OPENING_KEY) ?? null
  } catch {
    return null
  }
}

export const useOpeningSettings = create<OpeningSettings>()(() => ({ ...readOpeningSettings(keptText()), hand: null }))

useOpeningSettings.subscribe(({ door, window }, last) => {
  if (door === last.door && window === last.window) return
  try {
    globalThis.localStorage?.setItem(OPENING_KEY, JSON.stringify({ door, window }))
  } catch {
    // Not kept: the tool still remembers for this page.
  }
})

/** Whether the tool holds what its name put there, and not a pasted one. */
const ownHand = () => {
  const { hand } = useOpeningSettings.getState()
  return hand?.spec === useUI.getState().openingSpec ? hand : null
}

/** SPEC v57 rule 4: the name in the hand is the one that was pressed: a sliding glass door is a Door's, though it is glass. */
export function partInHand(): OpeningPart {
  const { glass, glazing } = useHeldGlass.getState()
  const pasted = { ...useUI.getState().openingSpec, glass: glass ?? undefined, glazing: glazing ?? undefined }
  return ownHand()?.part ?? partOfLook(lookOf(pasted, currentLevel().height))
}

/** A hook: the picture in the hand; none while that is a pasted one. */
export function useLookInHand(): OpeningLook | null {
  const spec = useUI((s) => s.openingSpec)
  return useOpeningSettings(({ hand, ...parts }) => (hand?.spec === spec ? parts[hand.part].look : null))
}

/** A pasted one that gave way to the other name: it is back with its own, until the tool is left (heldGlass.ts). */
interface Aside {
  ui: Pick<ReturnType<typeof useUI.getState>, 'openingSpec' | 'openingPreset' | 'openingFlip' | 'openingDepth'>
  glass: ReturnType<typeof useHeldGlass.getState>
}
const aside: Partial<Record<OpeningPart, Aside>> = {}

const presetOfLook = (look: OpeningLook): OpeningPreset =>
  look === 'window:glassWall' ? 'glassWall' : look === 'door:double' ? 'doubleDoor' : partOfLook(look) === 'door' ? 'door' : 'windowSmall'

/** The part's last picture into the hand, with what else was used last. */
function put(part: OpeningPart): void {
  const { look, used } = useOpeningSettings.getState()[part]
  const { style, glass, glazing, unit } = used
  const spec = structuredClone(specOfLook(look))
  if (style) spec.style = style
  // First, so that whoever hears of the tool's new spec finds whose it is.
  useOpeningSettings.setState({ hand: { part, spec } })
  rememberUnit(unit ?? FIRST_UNIT)
  // Of Door's glass what slides is the picture's to say. Glass blocks never slide, so a Sliding door of them is in clear glass (SPEC v57 rule 45).
  const blocks = look === 'door:glass' && glass?.pattern === 'blocks'
  holdGlass(blocks ? null : (glass ?? null), blocks ? null : ((look === 'door:glass' ? sliding(glass) : glazing) ?? null))
  useUI.setState({ openingSpec: spec, openingPreset: presetOfLook(look), openingDepth: undefined })
}

/** One of the two names is pressed: it has what it had in the hand last. */
export function takeOpening(part: OpeningPart): void {
  const { tool, openingSpec, openingPreset, openingFlip, openingDepth } = useUI.getState()
  if (tool === 'opening') {
    const now = partInHand()
    if (now === part) return
    if (!ownHand()) aside[now] = { ui: { openingSpec, openingPreset, openingFlip, openingDepth }, glass: useHeldGlass.getState() }
  }
  const pasted = aside[part]
  if (!pasted) return put(part)
  delete aside[part]
  useOpeningSettings.setState({ hand: null })
  useHeldGlass.setState(pasted.glass)
  useUI.setState(pasted.ui)
}

/** A picture under "New ...": the next one is that, whatever was in the hand (SPEC v57 rule 9). */
export function pickOpening(look: OpeningLook): void {
  const part = partOfLook(look)
  delete aside[part]
  useOpeningSettings.setState((all) => ({ [part]: { ...all[part], look } }))
  put(part)
}

useUI.subscribe((state, last) => {
  if (last.tool !== 'opening' || state.tool === 'opening') return
  delete aside.door
  delete aside.window
})

/** The frame and the leaf the next one gets: as used last, but a pasted one's are the first ones, as they always were. */
export function finishesToPlace({ style }: Pick<OpeningSpec, 'style'>): Pick<Opening, 'frame' | 'leaf'> {
  const hand = ownHand()
  const used = hand ? useOpeningSettings.getState()[hand.part].used : {}
  return structuredClone({ frame: used.frame ?? DEFAULT_FINISH.frame(style), leaf: used.leaf ?? DEFAULT_FINISH.leaf() })
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** What a field says of the next one: a frame that is only its style's own says nothing, nor does Thin that is no field at all. */
function usedOf(opening: Opening, field: keyof UsedLast): UsedLast {
  if (field === 'frame' && same(opening.frame, DEFAULT_FINISH.frame(opening.style))) return { frame: undefined }
  if (field === 'unit') return { unit: opening.unit ?? { kind: 'thin' } }
  return { [field]: opening[field] }
}

// Whatever changed it, a card, the brush or a handle: only an undo and another house are nobody's hand on it.
useHouse.subscribe((state, last) => {
  if (state.doc === last.doc || state.past.length === 0 || state.past.length < last.past.length) return
  const heard: Partial<Record<OpeningPart, UsedLast>> = {}
  for (const opening of Object.values(state.doc.openings)) {
    const was = last.doc.openings[opening.id]
    if (!was || was === opening) continue
    const changed = FIELDS.filter((field) => !same(was[field], opening[field]))
    const look = changed.length > 0 ? lookOfOpening(state.doc, opening.id) : null
    if (look) heard[partOfLook(look)] = Object.assign(heard[partOfLook(look)] ?? {}, ...changed.map((field) => usedOf(opening, field)))
  }
  for (const [part, used] of Object.entries(heard) as [OpeningPart, UsedLast][]) {
    useOpeningSettings.setState((all) => ({ [part]: { ...all[part], used: { ...all[part].used, ...used } } }))
  }
})
