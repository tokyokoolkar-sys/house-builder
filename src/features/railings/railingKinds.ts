// v19: the railing kinds and what each allows (SPEC v19 rule 7). The fences stand on bare ground and go higher.
import { RAILING_FENCE_MAX, RAILING_MAX } from '../../core/constants'
import type { RailingKind } from '../../core/types'

/** v15's kinds, the only ones a save before v15 may name */
export const RAILING_KINDS_V14: readonly RailingKind[] = ['bars', 'glass', 'solid']
/** v19: the fences */
export const FENCE_KINDS: readonly RailingKind[] = ['picket', 'slatted', 'panel', 'wire']
export const RAILING_KINDS: readonly RailingKind[] = [...RAILING_KINDS_V14, ...FENCE_KINDS]

export const isFence = (kind: RailingKind): boolean => FENCE_KINDS.includes(kind)

/** The tallest a railing of this kind may be, metres from its foot: fences RAILING_FENCE_MAX, the rest RAILING_MAX. */
export const railingMax = (kind: RailingKind): number => (isFence(kind) ? RAILING_FENCE_MAX : RAILING_MAX)

/** The kind a railing is built as: a fence draws as the solid kind until the fences track builds its own. */
export const builtKind = (kind: RailingKind): RailingKind => (isFence(kind) ? 'solid' : kind)
