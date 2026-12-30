// v57: what a shape's two modes are called, in its bar and before it is placed. Apart from the components, whose files export nothing else.
import type { ShapeMode } from '../../core/types'

export const MODE_NAMES: Record<ShapeMode, string> = { solid: 'Adds', cut: 'Cuts' }
