// v55 (SPEC v55 rules 16 and 42): how a railing looks, in one word: a finished style, or Plain and of which kind. It is what a
// picture of the strip stands for and what the Railing tool remembers. Pure.
import { STYLE_COLOURS, STYLE_KIND, styledRailing } from '../../core/stairStyles'
import type { Railing, RailingKind, StairStyle } from '../../core/types'
import { untextured } from '../catalog/catalogRules'
import { clampRailingHeight, RAILING_KINDS_V22 } from './railingKinds'
import { screenFacade } from './screen/screenFace'

export type RailingLook = StairStyle | `plain-${RailingKind}`

export const isStyle = (look: string): look is StairStyle => Object.hasOwn(STYLE_COLOURS, look)

/** In the strip's order. */
export const RAILING_LOOKS: readonly RailingLook[] = [...(Object.keys(STYLE_COLOURS) as StairStyle[]), ...RAILING_KINDS_V22.map((kind) => `plain-${kind}` as const)]

export const kindOfLook = (look: RailingLook): RailingKind => (isStyle(look) ? STYLE_KIND[look] : (look.slice('plain-'.length) as RailingKind))

export const lookOf = ({ style, kind }: Pick<Railing, 'style' | 'kind'>): RailingLook => style ?? `plain-${kind}`

/** The railing with this look: its place, its colours chosen by hand and, as far as the kind goes, its height stay. */
export function withLook(railing: Railing, look: RailingLook): Railing {
  if (lookOf(railing) === look) return railing
  if (isStyle(look)) return styledRailing(railing, look)
  const kind = kindOfLook(look)
  const next = { ...styledRailing(railing, undefined), kind, height: clampRailingHeight(railing.height, kind) }
  if (kind !== 'screen') return next
  // v36: a screen carries a pattern, the Slats when it has none; v40 (SPEC v40 rule 5): and no texture.
  return { ...next, finish: untextured(next.finish), facade: next.facade?.kind === 'pattern' ? next.facade : screenFacade() }
}
