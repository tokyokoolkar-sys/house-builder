// What a tool holds under the pointer before it is placed (SPEC v55 rule 21): the thing itself in its own colours, a little
// see-through, with a light line round it (scene/highlight/GhostOutline). What cannot stand is red (rule 24), and only that.
import { MeshStandardMaterial } from 'three'
import { COLOR_INVALID, INVALID_OPACITY } from '../../core/constants'

/** How a stair or a railing is drawn: placed, under the pointer, or where it cannot stand. */
export type Drawn = 'solid' | 'ghost' | 'invalid'

const GHOST_OPACITY = 0.75

/** What cannot stand. */
export const INVALID = new MeshStandardMaterial({ color: COLOR_INVALID, transparent: true, opacity: INVALID_OPACITY, depthWrite: false })

/** What surfaceMaterial needs to know of it. One shared material for each colour, so a moving pointer makes none. */
export const seeThrough = (look: Drawn): { opacity: number; inDepth: true } | undefined => (look === 'ghost' ? { opacity: GHOST_OPACITY, inDepth: true } : undefined)
