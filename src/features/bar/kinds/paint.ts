// v57 (SPEC v57 rules 8, 10 and 12): Paint in the hand: every finish by what takes it. It places nothing, so its strip has no "New ...".
import { useStickyKeys } from '../../../core/stickyKeys'
import { armBrush, useBrush } from '../../paint/brushStore'
import { BrushAhead, PaintAhead } from '../../paint/PaintAhead'
import { COLOUR_MENU, PaintHead, TEXTURE_MENU } from '../../paint/PaintHead'
import { PAINT_PICTURES, type PaintLook } from '../partPictures'
import type { KindFile } from './record'

const HOW = 'Click one side of a wall, or any other part of the house; drag over several to paint them all.'
/** With Pick still on, the next click would take another finish up in place of the one just pressed. */
function take(look: string): void {
  useStickyKeys.getState().setPick(false)
  armBrush(look as PaintLook)
}

const PICKS = 'Click what the finish is to be taken from.'

export const paint: KindFile = {
  parts: [
    {
      id: 'paint',
      places: [],
      First: BrushAhead,
      ahead: [PaintAhead],
      strip: {
        title: 'Paint',
        noun: 'paint',
        how: HOW,
        useHow: () => (useStickyKeys((s) => s.pick) ? PICKS : HOW),
        idle: 'Pick one to paint with it.',
        pictures: PAINT_PICTURES,
        // A texture stands in place of the finish, and "Colour only" leaves each part its own.
        useLook: () => useBrush((s) => (s.texture || s.colourOnly ? null : `${s.family}:${s.kind}`)),
        pick: take,
        Before: PaintHead,
        menus: [COLOUR_MENU, TEXTURE_MENU],
      },
    },
  ],
}
