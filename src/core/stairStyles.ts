// v55 (SPEC v55 rules 14 to 16): the finished styles' colours, and what putting a style on a stair, a hole's railing or a placed
// railing changes in its record. Pure, tested. How a style is drawn is not here.
import { clampRailingHeight } from '../features/railings/railingKinds'
import { DEFAULT_FINISH } from './finishes'
import type { PickedColours, Railing, RailingKind, Stair, StairFinish, StairStyle, TrimFinish, Void } from './types'

interface StyleColours {
  /** the default wood of each family: a stair's treads, and a railing's handrail */
  wood: { stair: StairFinish; trim: TrimFinish }
  /** all the rest but the glass */
  frame: TrimFinish
}

const wood = (): StyleColours['wood'] => ({ stair: DEFAULT_FINISH.stair(), trim: { kind: 'wood', color: '#b98a5e' } })

/** Each style's own two colours. */
export const STYLE_COLOURS: Record<StairStyle, StyleColours> = {
  classic: { wood: wood(), frame: { kind: 'painted', color: '#f3efe7' } },
  // Powder-coated, which is paint: bare metal shows only what it mirrors, and in a room that was a black shape without edges.
  steelWood: { wood: wood(), frame: { kind: 'painted', color: '#484c50' } },
  glass: { wood: wood(), frame: { kind: 'painted', color: '#f3efe7' } },
  plaster: { wood: wood(), frame: { kind: 'painted', color: '#efe9df' } },
}

/** The kind of railing nearest to each style (rule 16). */
export const STYLE_KIND: Record<StairStyle, RailingKind> = { classic: 'bars', steelWood: 'bars', glass: 'glass', plaster: 'solid' }

/** Whether two finishes are the same in every field. */
function same(a: object, b: object): boolean {
  const [one, other] = [a as Record<string, unknown>, b as Record<string, unknown>]
  return [...new Set([...Object.keys(one), ...Object.keys(other)])].every((key) => one[key] === other[key])
}

/** The colours a hand chose, as the record keeps them: absent when neither. */
function kept(picked: PickedColours): PickedColours | undefined {
  const { wood, frame } = picked
  return wood || frame ? { ...(wood ? { wood } : {}), ...(frame ? { frame } : {}) } : undefined
}

/** The second colour as a Plain part carries it: only one a hand chose. Nothing draws it there; the next style takes it up (rule 15). */
const carried = (colour: TrimFinish | undefined, picked: true | undefined) => (picked ? colour : undefined)

/** The part without the fields that are undefined, so one put back to Plain is the record it was. */
function tidied<T extends object>(part: T): T {
  const next = { ...part }
  for (const key of Object.keys(next) as (keyof T)[]) if (next[key] === undefined) delete next[key]
  return next
}

/**
 * The stair in this style, or Plain. A colour no hand chose becomes the style's own; a Plain stair's one colour, its
 * wood, counts as chosen when it is not the one a new stair gets, and a frame it carries always was (rule 15).
 */
export function styledStair(stair: Stair, style: StairStyle | undefined): Stair {
  const frame = carried(stair.frame, stair.picked?.frame)
  const wood = stair.style ? stair.picked?.wood : same(stair.finish, DEFAULT_FINISH.stair()) ? undefined : (true as const)
  const chosen = { frame: frame && (true as const) }
  if (!style) return tidied({ ...stair, style, frame, picked: kept(chosen), finish: wood ? stair.finish : DEFAULT_FINISH.stair() })
  const own = STYLE_COLOURS[style]
  return tidied({
    ...stair,
    style,
    finish: wood ? stair.finish : { ...own.wood.stair },
    frame: frame ?? { ...own.frame },
    picked: kept({ wood, ...chosen }),
  })
}

/** A railing's style and colours, by whatever names its record gives them. */
interface Colours {
  style?: StairStyle
  frame: TrimFinish
  rail?: TrimFinish
  picked?: PickedColours
}

/** A railing's colours in this style; a Plain one's one colour is its frame, and a handrail's it carries a hand chose. */
function styledColours(now: Colours, style: StairStyle | undefined): Colours {
  const rail = carried(now.rail, now.picked?.wood)
  const frame = now.style ? now.picked?.frame : same(now.frame, DEFAULT_FINISH.steel()) ? undefined : (true as const)
  const chosen = { wood: rail && (true as const) }
  if (!style) return { frame: frame ? now.frame : DEFAULT_FINISH.steel(), rail, picked: kept(chosen) }
  const own = STYLE_COLOURS[style]
  return {
    style,
    frame: frame ? now.frame : { ...own.frame },
    rail: rail ?? { ...own.wood.trim },
    picked: kept({ ...chosen, frame }),
  }
}

/** The placed railing in this style, or Plain: a style sets the nearest kind too, its height held to what that kind may be (rule 16). */
export function styledRailing(railing: Railing, style: StairStyle | undefined): Railing {
  const { frame, ...colours } = styledColours({ ...railing, frame: railing.finish }, style)
  const kind = style ? STYLE_KIND[style] : railing.kind
  const height = kind === railing.kind ? railing.height : clampRailingHeight(railing.height, kind)
  return tidied({ ...railing, style: undefined, rail: undefined, picked: undefined, ...colours, finish: frame, kind, height })
}

/** The void with its railing in this style, or Plain. */
export function styledVoid(shape: Void, style: StairStyle | undefined): Void {
  const now = { style: shape.railingStyle, frame: shape.railingFinish, rail: shape.railingRail, picked: shape.railingPicked }
  const next = styledColours(now, style)
  return tidied({ ...shape, railingStyle: next.style, railingFinish: next.frame, railingRail: next.rail, railingPicked: next.picked })
}
