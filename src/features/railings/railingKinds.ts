// v19: the railing kinds and what each allows (SPEC v19 rule 7). The fences stand on bare ground and go higher.
import { RAILING_FENCE_MAX, RAILING_MAX, SCREEN_MAX } from '../../core/constants'
import type { RailingKind } from '../../core/types'

/** v15's kinds, the only ones a save before v15 may name */
export const RAILING_KINDS_V14: readonly RailingKind[] = ['bars', 'glass', 'solid']
/** v19: the fences */
export const FENCE_KINDS: readonly RailingKind[] = ['picket', 'slatted', 'panel', 'wire']
export const RAILING_KINDS: readonly RailingKind[] = [...RAILING_KINDS_V14, ...FENCE_KINDS]

/** v36 (save v22, SPEC v36 rule 14): every kind a v22 save may name; a screen is never offered in a picker yet */
export const RAILING_KINDS_V22: readonly RailingKind[] = [...RAILING_KINDS, 'screen']

export const isFence = (kind: RailingKind): boolean => FENCE_KINDS.includes(kind)

/** The tallest a railing of this kind may be, metres from its foot: fences RAILING_FENCE_MAX, v36: a screen SCREEN_MAX, the rest RAILING_MAX. */
export const railingMax = (kind: RailingKind): number => (kind === 'screen' ? SCREEN_MAX : isFence(kind) ? RAILING_FENCE_MAX : RAILING_MAX)

