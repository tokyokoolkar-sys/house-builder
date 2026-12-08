// How every handle looks (SPEC v9 Q3): white at rest, pop while hovered or held, with a soft dark rim
// so that white still reads on pale plaster and grass.
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'

/** a handle's colour: pop while hovered or held, else white */
export const handleColor = (active: boolean): string => (active ? COLOR_POP : HANDLE_COLOR)

/** the rim drawn just behind a handle, a little larger than it */
export const HANDLE_RIM_COLOR = '#3b3129'
export const HANDLE_RIM_OPACITY = 0.55
/** a round handle's rim, as a share of its radius */
export const HANDLE_RIM_SCALE = 1.3
