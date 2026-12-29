// v51 (SPEC v51 rule 9): what gives light glows, and nothing else, however bright it is drawn. A thing that gives light
// says so in the alpha of the scene's picture, which is 1 everywhere else: a thing drawn with 2 there glows whole, with
// 1.5 by half. Glass in front keeps the mark, so a lamp glows through a pane; whatever solid stands before it covers it.
// It costs nothing to draw. EffectsGPU.tsx and atmosphereGL.ts read it, before the tone mapping. v57: 0 says that no outline
// may be laid over it (NO_OUTLINE), in WebGPU alone.
import { CustomBlending, OneFactor, ZeroFactor } from 'three'

/** For a solid material that gives light: drawn as before, with its `opacity` (1 + how much it glows) as its mark. */
export const MARKED = {
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: ZeroFactor,
  blendSrcAlpha: OneFactor,
  blendDstAlpha: ZeroFactor,
} as const

/** For light added to what is there: with its mark, `opacity`, on top of what the picture holds (0 for no glow). */
export const ADDED = {
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneFactor,
  blendSrcAlpha: OneFactor,
  blendDstAlpha: OneFactor,
} as const

/** The mark alone, on what is already drawn there: the sun's disc, which three's sky draws. */
export const MARK_ONLY = { ...ADDED, blendSrc: ZeroFactor } as const

/** Leaves the mark of what is there as it is (a custom blending would else blend it as it does the colours). */
export const NO_MARK = { blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const

/**
 * v57: drawn as any other thing, with a mark of 0: the outlines, laid over the finished picture, leave it out
 * (EffectsGPU.tsx). For what stands before everything, as a handle's rim does.
 */
export const NO_OUTLINE = { blending: CustomBlending, blendSrcAlpha: ZeroFactor, blendDstAlpha: ZeroFactor } as const

/** the glow's strength and how far it spreads (0 to 1), in WebGPU's bloom; atmosphereGL.ts has WebGL's, matched by eye */
export const GLOW = { strength: 0.3, radius: 0.6 } as const
/** nothing glows brighter than this: the sun's disc is drawn some thousand times as bright as a wall */
export const GLOW_MOST = 14
