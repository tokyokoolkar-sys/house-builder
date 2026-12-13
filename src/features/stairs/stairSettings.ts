// What the stair tool places next.
import { create } from 'zustand'
import { STAIR_TREAD, STAIR_WIDTH_DEFAULT } from '../../core/constants'
import type { Side, Stair, StairKind } from '../../core/types'

export interface StairSettings {
  width: number
  /** v12: the shape, the way an L, U or spiral turns, and an L or U's risers before its landing (unset: half) */
  kind: StairKind
  turn: Side
  split?: number
  /** v25: the going the next stair takes (SPEC V23); unset: STAIR_TREAD */
  going?: number
}

export const useStairSettings = create<StairSettings>()(() => ({ width: STAIR_WIDTH_DEFAULT, kind: 'straight', turn: 'left' }))

/**
 * The fields of a new stair the tool's card decides: only what its shape uses. New stairs have a railing (v12). v25: a
 * going other than STAIR_TREAD, on any kind but a spiral, which ignores it (SPEC V22).
 */
export function newStairShape({ kind, turn, split, going }: StairSettings): Pick<Stair, 'kind' | 'turn' | 'split' | 'going' | 'railing'> {
  return {
    kind,
    ...(kind === 'straight' ? {} : { turn }),
    ...((kind === 'l' || kind === 'u') && split !== undefined ? { split } : {}),
    ...(kind !== 'spiral' && going !== undefined && Math.abs(going - STAIR_TREAD) > 1e-9 ? { going } : {}),
    railing: true,
  }
}
