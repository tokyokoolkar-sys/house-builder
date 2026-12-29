// v57 (SPEC v57 rule 26): whose handles show: those of the one selected, or of several of one kind the one selected last.
import { useMemo } from 'react'
import { usePlacing } from '../core/groupActions'
import type { Id, Selection, SelectionKind } from '../core/types'
import { useUI } from '../core/ui'

const NONE: readonly Selection[] = []

/** Whether a copy or a saved part waits to be placed: the pointer is its, so what is selected has no handles and no numbers until it is down. */
export const useWaits = (): boolean => usePlacing((s) => s.placing !== null)

/**
 * All that a handle of this kind changes, the one it stands on last; empty where no handles show. In Edit mode they are there too, for a
 * size is set nowhere else: it only adds points (SPEC v57 rule 14, before v9 Q4).
 */
export function useHandled(kind: SelectionKind): readonly Id[] {
  const waits = useWaits()
  const selected = useUI((s) => (s.tool === 'select' && !waits ? s.selected : NONE))
  return useMemo(() => (selected.every((one) => one.kind === kind) ? selected.map(({ id }) => id) : []), [selected, kind])
}

/** What one of them is now, and how far it may go by itself. */
export interface Reach {
  value: number
  min: number
  max: number
}

/**
 * How far the held one goes, the last of them, when all of them go by as much: the first that can go no further stops all. One that is
 * past its limit already goes back, and no further on.
 */
export function commonReach(each: readonly Reach[]): Pick<Reach, 'min' | 'max'> {
  const own = each[each.length - 1]
  if (each.length === 1) return { min: own.min, max: own.max }
  const down = Math.max(...each.map(({ value, min }) => Math.min(0, min - value)))
  const up = Math.min(...each.map(({ value, max }) => Math.max(0, max - value)))
  return { min: tidied(own.value + down), max: tidied(own.value + up) }
}

/** A sum of metres without what adding leaves behind it. */
export const tidied = (metres: number): number => Math.round(metres * 1e6) / 1e6 + 0
