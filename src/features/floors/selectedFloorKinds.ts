// v24d (SPEC v24 F2): the kinds a drawn floor's own card offers: every floor finish and glass. Rooms and paint never offer glass.
import { ALL_FLOOR_FINISH_KINDS, GLASS_FLOOR_KINDS } from '../../core/constants'
import type { FloorFinishKind } from '../../core/types'

export const SELECTED_FLOOR_KINDS: readonly FloorFinishKind[] = [...ALL_FLOOR_FINISH_KINDS, ...GLASS_FLOOR_KINDS]
