// The brush: what it paints next, and what the stroke being made has passed over.
import { create } from 'zustand'
import { NATURAL } from '../../core/finishes'
import type { ColorRef } from '../../core/types'
import type { Brush, Target } from './brush'

interface BrushState extends Brush {
  /** the parts of the stroke in progress, in the order they were first passed */
  stroke: readonly Target[]
}

export const useBrush = create<BrushState>()(() => ({
  family: 'wall',
  kind: 'plaster',
  color: 'sage',
  colourOnly: false,
  stroke: [],
}))

type Naturals = Record<string, Record<string, ColorRef>>

/** Picks a kind; a colour that was the old kind's own follows to the new kind's own, as in the cards. */
export function setBrushKind(family: Brush['family'], kind: string): void {
  const { family: was, kind: old, color } = useBrush.getState()
  const natural = NATURAL as unknown as Naturals
  useBrush.setState({ family, kind, color: color === natural[was][old] ? natural[family][kind] : color })
}
