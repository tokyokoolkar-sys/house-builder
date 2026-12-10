// What the stair tool places next.
import { create } from 'zustand'
import { STAIR_WIDTH_DEFAULT } from '../../core/constants'
import type { Side, Stair, StairKind } from '../../core/types'

export interface StairSettings {
  width: number
  /** v12: the shape, the way an L, U or spiral turns, and an L or U's risers before its landing (unset: half) */
  kind: StairKind
  turn: Side
  split?: number
}

export const useStairSettings = create<StairSettings>()(() => ({ width: STAIR_WIDTH_DEFAULT, kind: 'straight', turn: 'left' }))

/** The fields of a new stair the tool's card decides: only what its shape uses. New stairs have a railing (v12). */
export function newStairShape({ kind, turn, split }: StairSettings): Pick<Stair, 'kind' | 'turn' | 'split' | 'railing'> {
  return {
    kind,
    ...(kind === 'straight' ? {} : { turn }),
    ...((kind === 'l' || kind === 'u') && split !== undefined ? { split } : {}),
    railing: true,
  }
}
