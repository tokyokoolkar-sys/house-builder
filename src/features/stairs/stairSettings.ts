// What the stair tool places next: the style, width, shape and going of the last stair placed or changed (SPEC v55 rule 35),
// kept in this browser under its own key and never in the house file.
import { create } from 'zustand'
import { STAIR_GOING_MAX, STAIR_GOING_MIN, STAIR_TREAD, STAIR_WIDTH_DEFAULT, STAIR_WIDTH_MAX, STAIR_WIDTH_MIN } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairRise } from '../../core/levels'
import { isBent, STAIR_SPLIT_MIN, stairBends } from '../../core/stairs'
import { STYLE_COLOURS, styledStair } from '../../core/stairStyles'
import type { HouseDoc, Stair, StairBend } from '../../core/types'
import { withStanding } from './landing'

/** As a stair keeps them; no style is Plain. */
export type StairSettings = Pick<Stair, 'style' | 'width' | 'kind' | 'turn' | 'split' | 'bends' | 'going'>

export const STAIR_KEY = 'house-builder:stair'

/** v55 (SPEC v55 rule 21): the very first stair. */
export const FIRST_STAIR: StairSettings = { style: 'classic', width: STAIR_WIDTH_DEFAULT }

const between = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && value >= min && value <= max
const isSide = (value: unknown): value is Stair['turn'] => value === 'left' || value === 'right'
const isSteps = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= STAIR_SPLIT_MIN

function readBend(value: unknown): StairBend | null {
  const { steps, turn, half, close } = (value ?? {}) as Partial<StairBend>
  if (!isSteps(steps) || !isSide(turn) || !turn) return null
  return { steps, turn, ...(half === true ? { half } : {}), ...(half === true && close === true ? { close } : {}) }
}

/** What was kept, field by field: one that says nothing sensible is left out. */
export function readStairSettings(text: string | null): StairSettings {
  let kept: Partial<Record<keyof StairSettings, unknown>> | null
  try {
    kept = JSON.parse(text ?? 'null')
  } catch {
    kept = null
  }
  if (kept === null || typeof kept !== 'object' || Array.isArray(kept)) return FIRST_STAIR
  const { style, width, kind, turn, split, bends, going } = kept
  const landings = Array.isArray(bends) ? bends.map(readBend) : null
  return {
    ...(typeof style === 'string' && Object.hasOwn(STYLE_COLOURS, style) ? { style: style as Stair['style'] } : {}),
    width: between(width, STAIR_WIDTH_MIN, STAIR_WIDTH_MAX) ? width : STAIR_WIDTH_DEFAULT,
    ...(kind === 'l' || kind === 'u' || kind === 'spiral' ? { kind } : {}),
    ...(isSide(turn) ? { turn } : {}),
    ...(isSteps(split) ? { split } : {}),
    ...(landings && !landings.includes(null) ? { bends: landings as StairBend[] } : {}),
    ...(between(going, STAIR_GOING_MIN, STAIR_GOING_MAX) ? { going } : {}),
  }
}

/** Merely touching localStorage can throw (some browsers block it): then the first stair it is, for this page. */
function keptText(): string | null {
  try {
    return globalThis.localStorage?.getItem(STAIR_KEY) ?? null
  } catch {
    return null
  }
}

export const useStairSettings = create<StairSettings>()(() => readStairSettings(keptText()))

useStairSettings.subscribe((settings) => {
  try {
    globalThis.localStorage?.setItem(STAIR_KEY, JSON.stringify(settings))
  } catch {
    // Not kept: the tool still remembers for this page.
  }
})

/** The next stair takes after this one, but for its handrail and railing: one switched off by hand is not carried on. */
export function rememberStair({ style, width, kind, turn, split, bends, going }: Stair): void {
  useStairSettings.setState({ style, width, kind, turn, split, bends, going }, true)
}

/**
 * The fields of a new stair the settings decide: only what its shape uses. v25: a going other than STAIR_TREAD, on any kind
 * but a spiral, which ignores it (SPEC V22). v55: its handrails and its railing upstairs come by themselves.
 */
export function newStairShape({ kind = 'straight', turn, split, bends, going }: StairSettings): Partial<Stair> {
  const old = kind === 'l' || kind === 'u'
  return {
    ...(bends && kind !== 'spiral' ? { bends } : {}),
    ...(kind === 'spiral' || (old && !bends) ? { kind, turn: turn ?? 'left' } : {}),
    ...(old && !bends && split !== undefined ? { split } : {}),
    ...(kind !== 'spiral' && going !== undefined && Math.abs(going - STAIR_TREAD) > 1e-9 ? { going } : {}),
    handrail: 'auto',
    railing: true,
  }
}

/** v55 (SPEC v55 rule 21): the stair the tool puts there, whole, as it would stand: a foot on a platform, landings a lower storey has the steps for. */
export function newStair(doc: HouseDoc, place: Pick<Stair, 'id' | 'levelId' | 'at' | 'dir' | 'width'>, settings: StairSettings): Stair {
  const stair = withStanding(doc, styledStair({ ...place, finish: DEFAULT_FINISH.stair(), ...newStairShape(settings) }, settings.style))
  return isBent(stair) ? withStanding(doc, { ...stair, bends: stairBends(stair, stairRise(doc, stair)) }) : stair
}
