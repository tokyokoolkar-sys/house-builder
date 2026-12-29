// v57 (SPEC v57 rule 26): whose handles show: those of the one selected, or of several of one kind the one selected last.
import { useMemo } from 'react'
import type { Id, Selection, SelectionKind } from '../core/types'
import { useUI } from '../core/ui'

const NONE: readonly Selection[] = []

/** All that a handle of this kind changes, the one it stands on last; empty where no handles show (SPEC v9 Q4). */
export function useHandled(kind: SelectionKind): readonly Id[] {
  const selected = useUI((s) => (s.tool === 'select' && !s.editing ? s.selected : NONE))
  return useMemo(() => (selected.every((one) => one.kind === kind) ? selected.map(({ id }) => id) : []), [selected, kind])
}
