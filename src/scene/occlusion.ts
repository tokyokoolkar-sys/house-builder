// v50: what the two renderers' occlusion shares (occlusionGPU.ts for WebGPU, Effects.tsx for WebGL).
import type { Look } from '../core/look'

/**
 * How near (metres) a surface has to be to darken another, and how dark that goes (the occlusion to this power). Outside
 * is picture A, which the user chose (DECISIONS "v50 round 1"). In Walk the corners fill the picture, and A's numbers
 * took 7% of the light of a room lit by lamps, against 3% with these (SPEC v50 rule 4).
 */
export const occlusionAt = (walking: boolean) => (walking ? { radius: 0.6, strength: 1 } : { radius: 1, strength: 1.5 })

/** v50: the film grain's strength by look (SPEC v50 rule 3): light in New; Classic keeps v3's. */
export const GRAIN: Record<Look, number> = { classic: 0.4, new: 0.08 }
