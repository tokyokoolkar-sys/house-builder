// v57 (SPEC v57 rule 25): in which fields the glass of several differs, for the card that shows one's and marks those.
import { shared } from '../../core/editEach'
import type { Glass } from '../../core/types'
import type { GlassField } from './GlassControls'

const GLASS_FIELDS = ['pattern', 'size', 'tint', 'roughness'] as const satisfies readonly (keyof Glass)[]
const BLOCK_FIELDS = ['w', 'h', 'joint'] as const

export function differing(glasses: readonly Glass[]): ReadonlySet<GlassField> {
  const blocks = glasses.flatMap(({ pattern, block }) => (pattern === 'blocks' && block ? [block] : []))
  return new Set<GlassField>([
    ...GLASS_FIELDS.filter((field) => shared(glasses, (glass) => glass[field]).mixed),
    ...(shared(glasses, ({ block }) => block !== undefined).mixed ? (['block'] as const) : []),
    ...BLOCK_FIELDS.filter((field) => shared(blocks, (block) => block[field]).mixed),
  ])
}
